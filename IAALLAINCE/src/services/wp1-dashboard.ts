import { z } from "zod";
import { ApiError } from "@/lib/http";
import * as repository from "@/repositories/wp1-data.repository";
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
export async function overview(query: Record<string, string>) {
  const f = schema.parse(query);
  const [datasets, facets, counts] = await Promise.all([
    repository.datasets(),
    repository.facets(f),
    repository.counts(f),
  ]);
  return {
    datasets,
    facets,
    counts,
    total: counts.reduce((a, x) => a + x.records, 0),
    mapped: counts.reduce((a, x) => a + x.mapped, 0),
    source: "User-supplied CSV upload",
    reviewStatus:
      "Imported source records; not an IAA approval or publication decision.",
    gaps: [
      "No feeder, substation, weather, soil temperature, crop-yield response or policy/document source was included in this upload.",
      "National food-grain estimates are not district statistics.",
      "Nearby results use straight-line distance only where coordinates are supplied.",
    ],
  };
}
export async function records(query: Record<string, string>) {
  return repository.records(schema.parse(query));
}
export async function detail(id: string) {
  z.uuid().parse(id);
  const row = await repository.record(id);
  if (!row) throw new ApiError(404, "NOT_FOUND", "Record not found");
  return row;
}
export async function features(query: Record<string, string>) {
  const rows = await repository.points(schema.parse(query));
  return {
    type: "FeatureCollection",
    truncated: rows.length > 10000,
    features: rows
      .slice(0, 10000)
      .map(({ latitude, longitude, ...properties }) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [longitude, latitude] },
        properties,
      })),
  };
}
export async function nearby(query: Record<string, string>) {
  const p = z
    .object({
      lat: z.coerce.number().min(-90).max(90),
      lng: z.coerce.number().min(-180).max(180),
      radius: z.coerce.number().min(0.1).max(500).default(25),
    })
    .parse(query);
  return {
    items: await repository.nearby(p.lat, p.lng, p.radius),
    radiusKm: p.radius,
    method: "Great-circle, straight-line distance; no driving-distance claim.",
    unavailable: [
      "Electric substations and feeders: no data supplied.",
      "Livestock feeders: no geocoded data supplied.",
      "Cold-chain and mandi distances: coordinates not supplied.",
    ],
  };
}
export async function profile(query: Record<string, string>) {
  const p = z
    .object({
      state: z.string().min(1).max(150),
      district: z.string().max(150).optional(),
      year: z.string().max(30).optional(),
    })
    .parse(query);
  const counts = await repository.counts(p);
  const data = await repository.records({ ...p, limit: 200, offset: 0 });
  return {
    location: p,
    counts,
    records: data,
    notice:
      "Only exact source location names are matched. Historical districts are not silently merged. National estimates are excluded from district claims.",
  };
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
