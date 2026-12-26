import { z } from "zod";
import { ApiError, InfrastructureError } from "@/lib/errors";
import {
  redactPublicRecord,
  redactPublicRecords,
} from "@/lib/public-redaction";
import * as repository from "@/repositories/wp1-data.repository";
import * as snapshot from "@/repositories/wp1-snapshot.repository";

const schema = z.object({
  dataset: z.string().max(80).optional(),
  state: z.string().max(150).optional(),
  district: z.string().max(150).optional(),
  year: z.string().max(30).optional(),
  yearFrom: z.string().max(30).optional(),
  yearTo: z.string().max(30).optional(),
  q: z.string().max(200).optional(),
  crop: z.string().max(150).optional(),
  crops: z.string().max(2000).optional(),
  season: z.string().max(150).optional(),
  unit: z.string().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(50000).default(0),
});

type DataSource = typeof repository | typeof snapshot;

function parseFilters(query: Record<string, string>) {
  const parsed = schema.parse(query);
  const crops = parsed.crops
    ? [
        ...new Set(
          parsed.crops
            .split(",")
            .map((name) => name.trim())
            .filter(Boolean),
        ),
      ].slice(0, 40)
    : undefined;
  return {
    ...parsed,
    crops,
    crop: crops?.length ? undefined : parsed.crop,
  };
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
  const f = parseFilters(query);
  return withData(async (source, mode) => {
    const [datasets, facets, counts, places, districts] = await Promise.all([
      source.datasets(),
      source.facets(f),
      source.counts(f),
      source.places(f),
      f.state
        ? source.districts({ ...f, district: undefined, q: undefined })
        : Promise.resolve(undefined),
    ]);
    const meta =
      mode === "snapshot" && "meta" in source
        ? await snapshot.meta()
        : {
            source: "User-supplied CSV / Excel uploads",
            reviewStatus:
              "Imported source records; not an IAA approval or publication decision.",
          };
    return {
      datasets,
      facets,
      counts,
      places,
      ...(districts ? { districts } : {}),
      total: counts.reduce((a, x) => a + x.records, 0),
      mapped: counts.reduce((a, x) => a + x.mapped, 0),
      source: meta.source,
      reviewStatus: meta.reviewStatus,
      dataMode: mode,
      gaps: [
        "No feeder, weather, soil temperature, crop-yield response or policy/document source was included in this upload.",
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
    const page = await source.records(parseFilters(query));
    return { ...page, items: redactPublicRecords(page.items) };
  });
}

function csvCell(value: unknown) {
  const text = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}

/** One request CSV for the current atlas filters, including unmapped rows. */
export async function exportView(query: Record<string, string>) {
  const filters = parseFilters({ ...query, limit: "100", offset: "0" });
  const wanted = String(query.datasets || "")
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean)
    .slice(0, 20);
  return withData(async (source) => {
    const items: Record<string, unknown>[] = [];
    let offset = 0;
    const pageSize = 100;
    const cap = 25000;
    while (items.length < cap) {
      const page = await source.records({
        ...filters,
        limit: pageSize,
        offset,
      });
      const batch = redactPublicRecords(page.items) as Record<string, unknown>[];
      for (const row of batch) {
        if (wanted.length && !wanted.includes(String(row.dataset_key || "")))
          continue;
        items.push(row);
        if (items.length >= cap) break;
      }
      if (!batch.length || offset + batch.length >= Number(page.total || 0))
        break;
      offset += batch.length;
    }
    const fields = [
      "id",
      "dataset_key",
      "dataset_title",
      "name",
      "state",
      "district",
      "year",
      "latitude",
      "longitude",
      "unit",
    ];
    const csv = [
      fields.map(csvCell).join(","),
      ...items.map((row) =>
        fields
          .map((field) =>
            csvCell(
              field === "dataset_title"
                ? row.dataset_title || row.dataset_key
                : row[field],
            ),
          )
          .join(","),
      ),
    ].join("\r\n");
    return new Response("\uFEFF" + csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition":
          'attachment; filename="iaalliance-current-view.csv"',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
        "X-Export-Rows": String(items.length),
      },
    });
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

export async function unlocated(query: Record<string, string>) {
  return withData(async (source) => {
    const items = redactPublicRecords(await source.unlocated(parseFilters(query)));
    return { items, total: items.length };
  });
}

export async function features(query: Record<string, string>) {
  return withData(async (source) => {
    const rows = await source.points(parseFilters(query));
    const cap = Math.min(
      10000,
      Math.max(
        100,
        Number(process.env.WP1_PUBLIC_MAP_FEATURES_MAX || 6000) || 6000,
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
      "Electrical feeders: no data supplied; substations have no coordinates supplied.",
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
    const data = await source.records({ ...p, limit: 100, offset: 0 });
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
