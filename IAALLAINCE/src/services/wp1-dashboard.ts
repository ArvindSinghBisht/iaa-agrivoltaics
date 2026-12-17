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

/** Keys safe to expose on the public WP1 API (allowlist, not blocklist). */
const PUBLIC_TOP_KEYS = new Set([
  "id",
  "dataset_key",
  "source_row",
  "name",
  "state",
  "district",
  "year",
  "latitude",
  "longitude",
  "raw",
  "quality_notes",
  "search_text",
  "dataset_title",
  "filename",
  "unit",
  "dataset_note",
  "imported_at",
  "distance_km",
]);

const PUBLIC_RAW_ALLOW = new Set([
  "code",
  "name",
  "status",
  "is_demo",
  "facility_type",
  "established_year",
  "latitude",
  "longitude",
  "location_accuracy",
  "state_name",
  "city_town",
  "city",
  "source_state",
  "source_district",
  "state_code",
  "dist_code",
  "year",
  "agricultural_year",
  "area_name",
  "crop_name",
  "season_name",
  "unit_name",
  "production",
  "source_value",
  "deshi_production_lakh",
  "improved_production_lakh",
  "total_production_lakh",
  "capacity_mw",
  "phase",
  "sector",
  "agency_name",
  "project_name",
  "approval_date",
  "source_serial",
  "project_cost_inr",
  "approved_grant_inr",
  "released_grant_inr",
  "programme",
  "legal_form",
  "resource_inst",
  "crops",
  "reg_no",
  "reg_date",
  "area_ha",
  "area_acres",
  "serial_no",
  "surfaced_wbm_km",
  "total_length_km",
  "surfaced_bt_cc_km",
  "surfaced_total_km",
  "unsurfaced_length_km",
]);

const PUBLIC_PII =
  /(?:\+91[\s\-_]*)?0?[6-9]\d{9}|[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g;

function scrubPublicText(value: string) {
  return value.replace(PUBLIC_PII, " ").replace(/\s{2,}/g, " ").trim();
}

function scrubPublicValue(value: unknown): unknown {
  if (typeof value === "string") return scrubPublicText(value);
  if (Array.isArray(value)) return value.map(scrubPublicValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = scrubPublicValue(v);
    }
    return out;
  }
  return value;
}

/** Keep only allowlisted public fields; omit contact/address and scrub residual PII. */
function redactPublicRecord<T>(row: T): T {
  if (!row || typeof row !== "object") return row;
  const source = row as Record<string, unknown>;
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(source)) {
    if (!PUBLIC_TOP_KEYS.has(key)) continue;
    copy[key] = source[key];
  }
  if (copy.raw && typeof copy.raw === "object" && !Array.isArray(copy.raw)) {
    const rawIn = copy.raw as Record<string, unknown>;
    const rawOut: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(rawIn)) {
      if (!PUBLIC_RAW_ALLOW.has(key)) continue;
      rawOut[key] = scrubPublicValue(value);
    }
    copy.raw = rawOut;
  }
  if (typeof copy.search_text === "string") {
    copy.search_text = scrubPublicText(copy.search_text);
  }
  if (Array.isArray(copy.quality_notes)) {
    copy.quality_notes = copy.quality_notes.map((note) =>
      typeof note === "string" ? scrubPublicText(note) : note,
    );
  }
  for (const key of ["name", "state", "district", "dataset_title", "dataset_note"]) {
    if (typeof copy[key] === "string") copy[key] = scrubPublicText(copy[key] as string);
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
