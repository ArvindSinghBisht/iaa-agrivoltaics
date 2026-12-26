import { readFile } from "node:fs/promises";
import path from "node:path";
import { redactAttributes } from "@/lib/public-redaction";
import { parseCropList, periodStartYear } from "@/lib/wp1-period";
import {
  addCropOutput,
  rankCropOutput,
  type CropOutput,
} from "@/lib/crop-output";
import type { Filters } from "@/repositories/wp1-data.repository";

type SnapshotDataset = {
  key: string;
  title: string;
  filename: string;
  theme: string;
  unit: string | null;
  note: string;
  fields: unknown;
  sha256: string;
  row_count: number;
  imported_at: string;
};

type SnapshotRecord = {
  id: string;
  dataset_key: string;
  source_row: number;
  name: string;
  state: string | null;
  district: string | null;
  year: string | null;
  latitude: number | null;
  longitude: number | null;
  raw: Record<string, unknown>;
  quality_notes: unknown;
  search_text: string;
};

type Snapshot = {
  generatedAt: string;
  source: string;
  reviewStatus: string;
  datasets: SnapshotDataset[];
  records: SnapshotRecord[];
};

let cached: Promise<Snapshot> | undefined;

/** Snapshot is public fallback data — keep only allowlisted source fields. */
function sanitizeSnapshot(snap: Snapshot): Snapshot {
  for (const row of snap.records) {
    row.raw = redactAttributes(row.raw);
  }
  return snap;
}

async function load(): Promise<Snapshot> {
  cached ??= readFile(
    path.resolve("data/wp1-dashboard-snapshot.json"),
    "utf8",
  ).then((text) => sanitizeSnapshot(JSON.parse(text) as Snapshot))
    .catch((error) => {
      cached = undefined;
      throw error;
    });
  return cached;
}

function match(f: Partial<Filters>, row: SnapshotRecord) {
  if (f.dataset && row.dataset_key !== f.dataset) return false;
  if (f.state && row.state !== f.state) return false;
  if (f.district && row.district !== f.district) return false;
  if (f.year) {
    /* Undated site and facility rows stay visible: those layers have no year. */
    if (row.year && row.year !== f.year) return false;
  } else {
    const rowYear = periodStartYear(row.year);
    const from = periodStartYear(f.yearFrom);
    const to = periodStartYear(f.yearTo);
    if (rowYear != null) {
      if (from != null && rowYear < from) return false;
      if (to != null && rowYear > to) return false;
    }
  }
  const crops = parseCropList(f.crops, f.crop);
  if (crops.length && !crops.includes(String(row.raw.crop_name || "")))
    return false;
  if (f.season && row.raw.season_name && row.raw.season_name !== f.season)
    return false;
  if (f.unit && row.raw.unit_name !== f.unit) return false;
  if (f.q) {
    const needle = f.q.toLowerCase();
    if (!row.search_text.toLowerCase().includes(needle)) return false;
  }
  return true;
}

export async function meta() {
  const snap = await load();
  return { source: snap.source, reviewStatus: snap.reviewStatus };
}

export async function datasets() {
  const snap = await load();
  return snap.datasets.map((d) => {
    const rows = snap.records.filter((r) => r.dataset_key === d.key);
    return {
      ...d,
      records: rows.length,
      mapped_records: rows.filter((r) => r.latitude != null).length,
      states: new Set(rows.map((r) => r.state).filter(Boolean)).size,
      districts: new Set(rows.map((r) => r.district).filter(Boolean)).size,
      first_period: rows.map((r) => r.year).filter(Boolean).sort()[0] ?? null,
      last_period:
        rows
          .map((r) => r.year)
          .filter(Boolean)
          .sort()
          .at(-1) ?? null,
    };
  });
}

export async function facets(f: Partial<Filters>) {
  const snap = await load();
  const scope = {
    ...f,
    crop: undefined,
    crops: undefined,
    year: undefined,
    yearFrom: undefined,
    yearTo: undefined,
    q: undefined,
  };
  const base = snap.records.filter((r) =>
    match({ ...scope, state: undefined, district: undefined }, r),
  );
  const withState = base.filter((r) =>
    match({ ...scope, district: undefined }, r),
  );
  const withDistrict = withState.filter((r) => match(scope, r));
  return {
    states: [
      ...new Set(
        base
          .map((r) => r.state)
          .filter(
            (name) => name && !/^india$/i.test(String(name).trim()),
          ),
      ),
    ].sort() as string[],
    districts: [
      ...new Set(
        withState
          .map((r) => r.district)
          .filter(
            (name) => name && !/^\d+$/.test(String(name).trim()),
          ),
      ),
    ].sort() as string[],
    years: [
      ...new Set(withDistrict.map((r) => r.year).filter(Boolean)),
    ].sort((a, b) => String(b).localeCompare(String(a))) as string[],
    crops: [
      ...new Set(
        withDistrict.map((r) => r.raw.crop_name).filter(Boolean) as string[],
      ),
    ].sort(),
    seasons: [
      ...new Set(
        withDistrict.map((r) => r.raw.season_name).filter(Boolean) as string[],
      ),
    ].sort(),
    units: [
      ...new Set(
        withDistrict.map((r) => r.raw.unit_name).filter(Boolean) as string[],
      ),
    ].sort(),
  };
}

export async function counts(f: Partial<Filters>) {
  const snap = await load();
  const rows = snap.records.filter((r) => match(f, r));
  const by = new Map<string, { dataset_key: string; records: number; mapped: number }>();
  for (const row of rows) {
    const cur = by.get(row.dataset_key) ?? {
      dataset_key: row.dataset_key,
      records: 0,
      mapped: 0,
    };
    cur.records += 1;
    if (row.latitude != null) cur.mapped += 1;
    by.set(row.dataset_key, cur);
  }
  return [...by.values()];
}

export async function districts(f: Partial<Filters>) {
  const snap = await load();
  const rows = snap.records.filter((r) => match({ ...f, district: undefined }, r));
  const by = new Map<
    string,
    {
      name: string;
      total: number;
      mapped: number;
      counts: Map<string, { dataset_key: string; records: number; mapped: number }>;
    }
  >();
  for (const row of rows) {
    const name = String(row.district || "").trim();
    const cur = by.get(name) ?? {
      name,
      total: 0,
      mapped: 0,
      counts: new Map(),
    };
    cur.total += 1;
    if (row.latitude != null) cur.mapped += 1;
    const count = cur.counts.get(row.dataset_key) ?? {
      dataset_key: row.dataset_key,
      records: 0,
      mapped: 0,
    };
    count.records += 1;
    if (row.latitude != null) count.mapped += 1;
    cur.counts.set(row.dataset_key, count);
    by.set(name, cur);
  }
  return [...by.values()].map((row) => ({
    ...row,
    counts: [...row.counts.values()],
  }));
}

export async function places(f: Partial<Filters>) {
  const snap = await load();
  const includeOutput = parseCropList(f.crops, f.crop).length > 0;
  const rows = snap.records.filter((r) =>
    match({ ...f, state: undefined, district: undefined }, r),
  );
  const by = new Map<
    string,
    {
      name: string;
      total: number;
      mapped: number;
      counts: Map<
        string,
        { dataset_key: string; records: number; mapped: number }
      >;
    } & CropOutput
  >();
  for (const row of rows) {
    const name = String(row.state || "").trim();
    if (!name || /^india$/i.test(name)) continue;
    if (!by.has(name))
      by.set(name, {
        name,
        total: 0,
        mapped: 0,
        counts: new Map(),
      });
    const cur = by.get(name)!;
    if (includeOutput && /^\d+(\.\d+)?$/.test(String(row.raw.production))) {
      addCropOutput(
        cur,
        String(row.raw.crop_name || ""),
        String(row.raw.unit_name || ""),
        Number(row.raw.production),
        String(row.raw.is_dummy) === "true",
      );
    }
    cur.total += 1;
    if (row.latitude != null) cur.mapped += 1;
    const count = cur.counts.get(row.dataset_key) ?? {
      dataset_key: row.dataset_key,
      records: 0,
      mapped: 0,
    };
    count.records += 1;
    if (row.latitude != null) count.mapped += 1;
    cur.counts.set(row.dataset_key, count);
  }
  const places = [...by.values()];
  if (includeOutput) rankCropOutput(places);
  return places.map((row) => ({
    ...row,
    counts: [...row.counts.values()],
  }));
}

export async function records(f: Filters) {
  const snap = await load();
  const matched = snap.records.filter((r) => match(f, r));
  const datasets = new Map(snap.datasets.map((d) => [d.key, d]));
  const slice = matched.slice(f.offset, f.offset + f.limit).map((r) => {
    const d = datasets.get(r.dataset_key);
    return {
      ...r,
      dataset_title: d?.title,
      filename: d?.filename,
      unit: d?.unit,
      dataset_note: d?.note,
      imported_at: d?.imported_at,
    };
  });
  return { items: slice, total: matched.length, limit: f.limit, offset: f.offset };
}

export async function record(id: string) {
  const snap = await load();
  const row = snap.records.find((r) => r.id === id);
  if (!row) return null;
  const d = snap.datasets.find((x) => x.key === row.dataset_key);
  return {
    ...row,
    dataset_title: d?.title,
    filename: d?.filename,
    unit: d?.unit,
    dataset_note: d?.note,
    imported_at: d?.imported_at,
  };
}

export async function unlocated(f: Partial<Filters>) {
  const snap = await load();
  const groups = new Map<
    string,
    {
      id: string;
      dataset_key: string;
      name: string;
      state: string | null;
      district: string | null;
      count: number;
    }
  >();
  for (const r of snap.records) {
    if (!match(f, r) || (r.latitude != null && r.longitude != null)) continue;
    const key = `${r.dataset_key}|${r.state ?? ""}|${r.district ?? ""}`;
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
      continue;
    }
    groups.set(key, {
      id: r.id,
      dataset_key: r.dataset_key,
      name: r.name,
      state: r.state,
      district: r.district,
      count: 1,
    });
  }
  return [...groups.values()].slice(0, 10000);
}

export async function points(f: Partial<Filters>) {
  const snap = await load();
  const cap = Math.min(
    10000,
    Math.max(100, Number(process.env.WP1_PUBLIC_MAP_FEATURES_MAX || 6000) || 6000),
  );
  return snap.records
    .filter((r) => match(f, r) && r.latitude != null && r.longitude != null)
    .slice(0, cap + 1)
    .map((r) => ({
      id: r.id,
      dataset_key: r.dataset_key,
      name: r.name,
      state: r.state,
      district: r.district,
      year: r.year,
      latitude: r.latitude as number,
      longitude: r.longitude as number,
    }));
}

export async function nearby(lat: number, lng: number, radiusKm: number) {
  const snap = await load();
  const toRad = (d: number) => (d * Math.PI) / 180;
  const items = snap.records
    .filter((r) => r.latitude != null && r.longitude != null)
    .map((r) => {
      const R = 6371;
      const dLat = toRad((r.latitude as number) - lat);
      const dLng = toRad((r.longitude as number) - lng);
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat)) *
          Math.cos(toRad(r.latitude as number)) *
          Math.sin(dLng / 2) ** 2;
      const km = 2 * R * Math.asin(Math.sqrt(a));
      return { ...r, distance_km: Math.round(km * 10) / 10 };
    })
    .filter((r) => r.distance_km <= radiusKm)
    .sort((a, b) => a.distance_km - b.distance_km)
    .slice(0, 100);
  return items;
}
