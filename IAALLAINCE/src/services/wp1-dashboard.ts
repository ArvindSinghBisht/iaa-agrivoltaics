import { z } from "zod";
import { ApiError, InfrastructureError } from "@/lib/errors";
import * as repository from "@/repositories/wp1-data.repository";
import * as snapshot from "@/repositories/wp1-snapshot.repository";

const schema = z.object({
  dataset: z.string().max(80).optional(),
  state: z.string().max(150).optional(),
  district: z.string().max(150).optional(),
  year: z.string().max(30).optional(),
  q: z.string().max(200).optional(),
  crop: z.string().max(150).optional(),
  season: z.string().max(150).optional(),
  unit: z.string().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(1000000).default(0),
});

type DataSource = typeof repository | typeof snapshot;

const PUBLIC_RAW_BLOCK =
  /^(contact|phone|mobile|email|whatsapp|contact_|address|full_?address|street|village|pin_?code|pincode|postal|zip|house|h_?no|door|landmark|location_detail)/i;
const PUBLIC_RAW_KEY =
  /(^|_)(address|street|village|pincode|pin_code|houseno|house_no|full_address)(_|$)/i;
const PUBLIC_PII =
  /(?:\+91[\s\-_]*)?0?[6-9]\d{9}|[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g;

function isBlockedPublicKey(key: string) {
  return PUBLIC_RAW_BLOCK.test(key) || PUBLIC_RAW_KEY.test(key);
}

function scrubPublicText(value: string, extra: string[] = []) {
  let next = value.replace(PUBLIC_PII, " ");
  for (const fragment of extra) {
    const trimmed = fragment.trim();
    if (trimmed.length < 6) continue;
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    next = next.replace(new RegExp(escaped, "ig"), " ");
  }
  return next.replace(/\s{2,}/g, " ").trim();
}

/** Drop personal contact and street-address fields before any public WP1 response. */
function redactPublicRecord<T>(row: T): T {
  if (!row || typeof row !== "object") return row;
  const copy = { ...(row as Record<string, unknown>) };
  const cleared: string[] = [];
  if (copy.raw && typeof copy.raw === "object" && !Array.isArray(copy.raw)) {
    const raw = { ...(copy.raw as Record<string, unknown>) };
    for (const key of Object.keys(raw)) {
      if (!isBlockedPublicKey(key)) continue;
      const value = raw[key];
      if (typeof value === "string" && value.trim()) cleared.push(value);
      raw[key] = "";
    }
    copy.raw = raw;
  }
  for (const key of Object.keys(copy)) {
    if (key === "raw" || key === "search_text" || !isBlockedPublicKey(key))
      continue;
    const value = copy[key];
    if (typeof value === "string" && value.trim()) cleared.push(value);
    copy[key] = "";
  }
  if (typeof copy.search_text === "string") {
    copy.search_text = scrubPublicText(copy.search_text, cleared);
  }
  return copy as T;
}

function redactPublicRecords<T>(rows: T[]): T[] {
  return rows.map((row) => redactPublicRecord(row));
}

function isDbUnavailable(error: unknown) {
  if (error instanceof InfrastructureError && error.code === "DATABASE_NOT_CONFIGURED")
    return true;
  const code = (error as { code?: string })?.code;
  return (
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    code === "57P01" ||
    code === "3D000" ||
    code === "42P01"
  );
}

async function withData<T>(
  run: (source: DataSource, mode: "database" | "snapshot") => Promise<T>,
): Promise<T> {
  try {
    return await run(repository, "database");
  } catch (error) {
    if (!isDbUnavailable(error)) throw error;
    return run(snapshot, "snapshot");
  }
}

export async function overview(query: Record<string, string>) {
  const f = schema.parse(query);
  return withData(async (source, mode) => {
    const [datasets, facets, counts] = await Promise.all([
      source.datasets(),
      source.facets(f),
      source.counts(f),
    ]);
    const meta =
      mode === "snapshot" && "meta" in source
        ? await snapshot.meta()
        : {
            source: "User-supplied CSV upload",
            reviewStatus:
              "Imported source records; not an IAA approval or publication decision.",
          };
    return {
      datasets,
      facets,
      counts,
      total: counts.reduce((a, x) => a + x.records, 0),
      mapped: counts.reduce((a, x) => a + x.mapped, 0),
      source: meta.source,
      reviewStatus: meta.reviewStatus,
      dataMode: mode,
      gaps: [
        "No feeder, substation, weather, soil temperature, crop-yield response or policy/document source was included in this upload.",
        "National food-grain estimates are not district statistics.",
        "Nearby results use straight-line distance only where coordinates are supplied.",
        ...(mode === "snapshot"
          ? [
              "Showing the bundled WP1 import packaged with the app because a live database is not configured here.",
            ]
          : []),
      ],
    };
  });
}

export async function records(query: Record<string, string>) {
  return withData(async (source) => {
    const page = await source.records(schema.parse(query));
    return { ...page, items: redactPublicRecords(page.items) };
  });
}

export async function detail(id: string) {
  z.uuid().parse(id);
  return withData(async (source) => {
    const row = await source.record(id);
    if (!row) throw new ApiError(404, "NOT_FOUND", "Record not found");
    return redactPublicRecord(row);
  });
}

export async function features(query: Record<string, string>) {
  return withData(async (source) => {
    const rows = await source.points(schema.parse(query));
    const cap = Math.min(
      5000,
      Math.max(
        100,
        Number(process.env.WP1_PUBLIC_MAP_FEATURES_MAX || 2500) || 2500,
      ),
    );
    return {
      type: "FeatureCollection",
      truncated: rows.length > cap,
      features: rows.slice(0, cap).map(({ latitude, longitude, ...properties }) => {
        const redacted = redactPublicRecord(properties) as Record<
          string,
          unknown
        >;
        return {
          type: "Feature",
          geometry: { type: "Point", coordinates: [longitude, latitude] },
          properties: redacted,
        };
      }),
    };
  });
}

export async function nearby(query: Record<string, string>) {
  const p = z
    .object({
      lat: z.coerce.number().min(-90).max(90),
      lng: z.coerce.number().min(-180).max(180),
      radius: z.coerce.number().min(0.1).max(500).default(25),
    })
    .parse(query);
  return withData(async (source) => ({
    items: redactPublicRecords(await source.nearby(p.lat, p.lng, p.radius)),
    radiusKm: p.radius,
    method: "Great-circle, straight-line distance; no driving-distance claim.",
    unavailable: [
      "Electric substations and feeders: no data supplied.",
      "Livestock feeders: no geocoded data supplied.",
      "Cold-chain and mandi distances: coordinates not supplied.",
    ],
  }));
}

export async function profile(query: Record<string, string>) {
  const p = z
    .object({
      state: z.string().min(1).max(150),
      district: z.string().max(150).optional(),
      year: z.string().max(30).optional(),
    })
    .parse(query);
  return withData(async (source) => {
    const counts = await source.counts(p);
    const data = await source.records({ ...p, limit: 200, offset: 0 });
    return {
      location: p,
      counts,
      records: { ...data, items: redactPublicRecords(data.items) },
      notice:
        "Only exact source location names are matched. Historical districts are not silently merged. National estimates are excluded from district claims.",
    };
  });
}

export async function compare(query: Record<string, string>) {
  const ids = z
    .array(z.uuid())
    .min(2)
    .max(4)
    .parse((query.ids || "").split(",").filter(Boolean));
  const items = await Promise.all(ids.map(detail));
  const datasets = new Set(items.map((x) => x.dataset_key));
  return {
    items,
    comparable: datasets.size === 1,
    notice:
      datasets.size === 1
        ? "Compare matching source fields and periods. Empty source fields remain unavailable."
        : "Different dataset types: descriptive comparison only; no cross-unit ranking.",
  };
}

export async function shading(input: unknown) {
  const p = z
    .object({
      height: z.number().positive().max(100),
      width: z.number().positive().max(100),
      pitch: z.number().positive().max(1000),
      tilt: z.number().min(0).max(90),
      sunElevation: z.number().min(0).max(90),
    })
    .parse(input);
  if (p.sunElevation <= 0)
    return {
      inputs: p,
      shadowLength: null,
      coverage: null,
      notice: "Sun at or below horizon; daytime shadow estimate unavailable.",
    };
  const rad = Math.PI / 180;
  const length =
    p.width * Math.cos(p.tilt * rad) +
    (p.height + p.width * Math.sin(p.tilt * rad)) /
      Math.tan(p.sunElevation * rad);
  return {
    inputs: p,
    shadowLength: length,
    coverage: Math.min(1, length / p.pitch),
    notice:
      "Illustrative cross-section geometry using your supplied sun elevation. Not an annual irradiance, thermal, weather or crop-yield model.",
  };
}
