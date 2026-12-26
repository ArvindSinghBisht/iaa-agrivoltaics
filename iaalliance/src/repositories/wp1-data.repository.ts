import { execute, pool } from "@/infrastructure/database/connection";
import type { PoolClient } from "pg";
import { parseCropList, periodStartYear } from "@/lib/wp1-period";
import {
  addCropOutput,
  rankCropOutput,
  type CropOutput,
} from "@/lib/crop-output";
export type Filters = {
  dataset?: string;
  state?: string;
  district?: string;
  year?: string;
  yearFrom?: string;
  yearTo?: string;
  q?: string;
  crop?: string;
  crops?: string[];
  season?: string;
  unit?: string;
  limit: number;
  offset: number;
};
const DISTRICT_ALIASES: Record<string, string> = {
  ahemdabad: "Ahmedabad",
  ahmadabad: "Ahmedabad",
};
function normalizeDistrictName(raw: unknown): string {
  const cleaned = String(raw || "")
    .replace(/\(cid:\d+\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return DISTRICT_ALIASES[cleaned.toLowerCase()] || cleaned;
}
function districtFilterVariants(raw: string): string[] {
  const canon = normalizeDistrictName(raw);
  const low = canon.toLowerCase();
  const variants = new Set<string>([raw.trim(), canon]);
  for (const [alias, target] of Object.entries(DISTRICT_ALIASES)) {
    if (target.toLowerCase() === low) {
      variants.add(alias);
      variants.add(alias.charAt(0).toUpperCase() + alias.slice(1));
    }
  }
  return [...variants].filter(Boolean);
}
export function where(f: Partial<Filters>, alias = "r") {
  const values: unknown[] = [];
  const parts: string[] = [];
  for (const key of ["dataset", "state"] as const)
    if (f[key]) {
      values.push(f[key]);
      parts.push(
        `${alias}.${key === "dataset" ? "dataset_key" : key}=$${values.length}`,
      );
    }
  if (f.district) {
    const variants = districtFilterVariants(f.district).map((v) =>
      v.toLowerCase(),
    );
    values.push(variants);
    parts.push(
      `LOWER(regexp_replace(trim(regexp_replace(${alias}.district, '\\(cid:[0-9]+\\)', '', 'gi')), '\\s+', ' ', 'g'))=ANY($${values.length}::text[])`,
    );
  }
  if (f.year) {
    values.push(f.year);
    /* Undated site and facility rows stay visible: those layers have no year. */
    parts.push(
      `(${alias}.year IS NULL OR ${alias}.year = '' OR ${alias}.year=$${values.length})`,
    );
  } else {
    const from = periodStartYear(f.yearFrom);
    const to = periodStartYear(f.yearTo);
    if (from != null) {
      values.push(from);
      parts.push(
        `(${alias}.year IS NULL OR ${alias}.year = '' OR NULLIF(substring(${alias}.year from '^[0-9]{4}'), '')::int >= $${values.length})`,
      );
    }
    if (to != null) {
      values.push(to);
      parts.push(
        `(${alias}.year IS NULL OR ${alias}.year = '' OR NULLIF(substring(${alias}.year from '^[0-9]{4}'), '')::int <= $${values.length})`,
      );
    }
  }
  const crops = parseCropList(f.crops, f.crop);
  if (crops.length === 1) {
    values.push(crops[0]);
    parts.push(`${alias}.raw->>'crop_name'=$${values.length}`);
  } else if (crops.length > 1) {
    values.push(crops);
    parts.push(`${alias}.raw->>'crop_name'=ANY($${values.length}::text[])`);
  }
  if (f.season) {
    values.push(f.season);
    /* Annual and undated layers have no season, so a season chip must not hide them. */
    parts.push(
      `(${alias}.raw->>'season_name' IS NULL OR ${alias}.raw->>'season_name' = '' OR ${alias}.raw->>'season_name'=$${values.length})`,
    );
  }
  if (f.unit) {
    values.push(f.unit);
    parts.push(`${alias}.raw->>'unit_name'=$${values.length}`);
  }
  if (f.q) {
    values.push("%" + f.q.replace(/[\\%_]/g, "\\$&") + "%");
    parts.push(`${alias}.search_text ILIKE $${values.length}`);
  }
  return { sql: parts.length ? " WHERE " + parts.join(" AND ") : "", values };
}
export async function datasets() {
  return (
    await execute(`SELECT d.key,d.title,d.filename,d.theme,d.unit,d.note,d.fields,d.sha256,d.row_count,
 to_char(d.imported_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS imported_at,
 count(r.id)::int AS records,count(r.latitude)::int AS mapped_records,
 count(DISTINCT r.state)::int AS states,count(DISTINCT r.district)::int AS districts,
 min(r.year) AS first_period,max(r.year) AS last_period FROM wp1.datasets d LEFT JOIN wp1.records r ON r.dataset_key=d.key GROUP BY d.key ORDER BY d.title`)
  ).rows;
}
export async function facets(f: Partial<Filters>) {
  const base = {
    ...f,
    q: undefined,
    crop: undefined,
    crops: undefined,
    year: undefined,
    yearFrom: undefined,
    yearTo: undefined,
  };
  const w = where({
    ...base,
    state: undefined,
    district: undefined,
  });
  const d = where({ ...base, district: undefined });
  const y = where(base);
  const [stateRows, districtRows, yearRows, extra] = await Promise.all([
    execute(
      `SELECT DISTINCT r.state FROM wp1.records r${w.sql}${w.sql ? " AND " : " WHERE "}r.state IS NOT NULL ORDER BY r.state`,
      w.values,
    ),
    execute(
      `SELECT DISTINCT r.district FROM wp1.records r${d.sql}${d.sql ? " AND " : " WHERE "}r.district IS NOT NULL ORDER BY r.district`,
      d.values,
    ),
    execute(
      `SELECT DISTINCT r.year FROM wp1.records r${y.sql}${y.sql ? " AND " : " WHERE "}r.year IS NOT NULL ORDER BY r.year DESC`,
      y.values,
    ),
    execute(
      `SELECT DISTINCT raw->>'crop_name' AS crop,raw->>'season_name' AS season,raw->>'unit_name' AS unit FROM wp1.records r${y.sql}`,
      y.values,
    ),
  ]);
  const states = stateRows.rows
    .map((x) => x.state)
    .filter((name) => name && !/^india$/i.test(String(name).trim()));
  const districts = [
    ...new Set(
      districtRows.rows
        .map((x) => normalizeDistrictName(x.district))
        .filter(
          (name) =>
            name &&
            !/^\d+$/.test(name) &&
            !/^\d+\s*kV\b/i.test(name),
        ),
    ),
  ].sort((a, b) => a.localeCompare(b));
  const years = yearRows.rows.map((x) => x.year);
  return {
    states,
    districts,
    years,
    crops: [...new Set(extra.rows.map((x) => x.crop).filter(Boolean))].sort(),
    seasons: [
      ...new Set(extra.rows.map((x) => x.season).filter(Boolean)),
    ].sort(),
    units: [...new Set(extra.rows.map((x) => x.unit).filter(Boolean))].sort(),
  };
}
export async function records(f: Filters) {
  const w = where(f);
  const [count, rows] = await Promise.all([
    execute(
      "SELECT count(*)::int AS total FROM wp1.records r" + w.sql,
      w.values,
    ),
    execute(
      `SELECT r.*,d.title AS dataset_title,d.filename,d.unit,d.note AS dataset_note,to_char(d.imported_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS imported_at FROM wp1.records r JOIN wp1.datasets d ON d.key=r.dataset_key${w.sql} ORDER BY r.dataset_key,r.source_row LIMIT $${w.values.length + 1} OFFSET $${w.values.length + 2}`,
      [...w.values, f.limit, f.offset],
    ),
  ]);
  return {
    items: rows.rows,
    total: count.rows[0].total,
    limit: f.limit,
    offset: f.offset,
  };
}
export async function record(id: string) {
  return (
    await execute(
      `SELECT r.*,d.title AS dataset_title,d.filename,d.unit,d.note AS dataset_note,to_char(d.imported_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS imported_at FROM wp1.records r JOIN wp1.datasets d ON d.key=r.dataset_key WHERE r.id=$1`,
      [id],
    )
  ).rows[0];
}
/** Public map payload cap (+1 so callers can detect truncation). */
export function publicMapFeatureCap() {
  const n = Number(process.env.WP1_PUBLIC_MAP_FEATURES_MAX || 6000);
  return Math.min(10000, Math.max(100, Number.isFinite(n) ? n : 6000));
}

/** Records with no coordinates, grouped by place so every dataset stays represented compactly. */
export async function unlocated(f: Partial<Filters>) {
  const w = where(f);
  return (
    await execute(
      `SELECT (array_agg(r.id ORDER BY r.id))[1] AS id,
              r.dataset_key,
              (array_agg(r.name ORDER BY r.id))[1] AS name,
              r.state,
              r.district,
              count(*)::int AS count
       FROM wp1.records r${w.sql}${w.sql ? " AND " : " WHERE "}r.latitude IS NULL
       GROUP BY r.dataset_key, r.state, r.district
       ORDER BY r.dataset_key, r.state NULLS LAST, r.district NULLS LAST
       LIMIT 10000`,
      w.values,
    )
  ).rows;
}
export async function points(f: Partial<Filters>) {
  const w = where(f);
  const cap = publicMapFeatureCap();
  return (
    await execute(
      `SELECT r.id,r.dataset_key,r.name,r.state,r.district,r.latitude,r.longitude,r.quality_notes,r.raw->>'location_accuracy' AS location_accuracy FROM wp1.records r${w.sql}${w.sql ? " AND " : " WHERE "}r.latitude IS NOT NULL ORDER BY r.id LIMIT $${w.values.length + 1}`,
      [...w.values, cap + 1],
    )
  ).rows;
}
export async function nearby(lat: number, lng: number, radius: number) {
  return (
    await execute(
      `SELECT * FROM (SELECT r.id,r.name,r.dataset_key,r.state,r.district,r.latitude,r.longitude,r.raw->>'location_accuracy' AS location_accuracy,
 6371*2*asin(sqrt(least(1.0,greatest(0.0,power(sin(radians(r.latitude-$1)/2),2)+cos(radians($1))*cos(radians(r.latitude))*power(sin(radians(r.longitude-$2)/2),2))))) AS distance_km FROM wp1.records r WHERE r.latitude IS NOT NULL) p WHERE distance_km <= $3 ORDER BY distance_km,id LIMIT 100`,
      [lat, lng, radius],
    )
  ).rows;
}
export async function counts(f: Partial<Filters>) {
  const w = where(f);
  return (
    await execute(
      `SELECT r.dataset_key,count(*)::int AS records,count(latitude)::int AS mapped FROM wp1.records r${w.sql} GROUP BY r.dataset_key ORDER BY r.dataset_key`,
      w.values,
    )
  ).rows;
}
/** Per-district totals for one state, so Coverage does not page every source row. */
export async function districts(f: Partial<Filters>) {
  const w = where({ ...f, district: undefined });
  const rows = (
    await execute(
      `SELECT coalesce(nullif(trim(r.district), ''), '') AS district,
              r.dataset_key,
              count(*)::int AS records,
              count(r.latitude)::int AS mapped
       FROM wp1.records r${w.sql}
       GROUP BY 1, r.dataset_key
       ORDER BY 1, r.dataset_key`,
      w.values,
    )
  ).rows as {
    district: string;
    dataset_key: string;
    records: number;
    mapped: number;
  }[];
  const by = new Map<
    string,
    {
      name: string;
      total: number;
      mapped: number;
      counts: { dataset_key: string; records: number; mapped: number }[];
    }
  >();
  for (const row of rows) {
    const name = String(row.district || "").trim();
    const cur = by.get(name) ?? { name, total: 0, mapped: 0, counts: [] };
    cur.total += row.records;
    cur.mapped += row.mapped;
    cur.counts.push({
      dataset_key: row.dataset_key,
      records: row.records,
      mapped: row.mapped,
    });
    by.set(name, cur);
  }
  return [...by.values()];
}
/** Per-state totals so Coverage can colour India in one summary request. */
export async function places(f: Partial<Filters>) {
  const w = where({ ...f, state: undefined, district: undefined });
  const rows = (
    await execute(
      `SELECT r.state,
              r.dataset_key,
              count(*)::int AS records,
              count(r.latitude)::int AS mapped,
              coalesce(sum(CASE WHEN r.raw->>'production' ~ '^[0-9]+(\\.[0-9]+)?$' THEN (r.raw->>'production')::double precision ELSE 0 END), 0)::double precision AS production
       FROM wp1.records r${w.sql}${w.sql ? " AND " : " WHERE "}r.state IS NOT NULL
       GROUP BY r.state,r.dataset_key
       ORDER BY r.state,r.dataset_key`,
      w.values,
    )
  ).rows as {
    state: string;
    dataset_key: string;
    records: number;
    mapped: number;
    production: number;
  }[];
  const by = new Map<
    string,
    {
      name: string;
      total: number;
      mapped: number;
      production: number;
      counts: {
        dataset_key: string;
        records: number;
        mapped: number;
        production: number;
      }[];
    } & CropOutput
  >();
  for (const row of rows) {
    const name = String(row.state || "").trim();
    if (!name || /^india$/i.test(name)) continue;
    const cur = by.get(name) ?? {
      name,
      total: 0,
      mapped: 0,
      production: 0,
      counts: [],
    };
    cur.total += row.records;
    cur.mapped += row.mapped;
    cur.production += Number(row.production || 0);
    cur.counts.push({
      dataset_key: row.dataset_key,
      records: row.records,
      mapped: row.mapped,
      production: Number(row.production || 0),
    });
    by.set(name, cur);
  }
  const activeCrops = parseCropList(f.crops, f.crop);
  if (activeCrops.length > 0 && by.size > 0) {
    const cropRows = (
      await execute(
        `SELECT r.state,
                r.raw->>'crop_name' AS crop,
                r.raw->>'unit_name' AS unit,
                bool_or(r.raw->>'is_dummy' = 'true') AS sample,
                sum((r.raw->>'production')::numeric)::double precision AS production
         FROM wp1.records r${w.sql}${w.sql ? " AND " : " WHERE "}r.state IS NOT NULL AND r.raw->>'crop_name' IS NOT NULL
           AND r.raw->>'production' ~ '^[0-9]+(\\.[0-9]+)?$'
         GROUP BY r.state, r.raw->>'crop_name', r.raw->>'unit_name'`,
        w.values,
      )
    ).rows as {
      state: string;
      crop: string;
      unit: string;
      sample: boolean;
      production: number;
    }[];
    for (const cr of cropRows) {
      const cur = by.get(String(cr.state || "").trim());
      if (!cur) continue;
      addCropOutput(cur, cr.crop, cr.unit, cr.production, cr.sample);
    }
    rankCropOutput([...by.values()]);
  }
  return [...by.values()];
}
export async function transaction<T>(fn: (client: PoolClient) => Promise<T>) {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtext('iaa-wp1-source-import'))",
    );
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
export async function importDataset(
  client: PoolClient,
  d: Record<string, unknown>,
  rows: Record<string, unknown>[],
) {
  const old = (
    await client.query("SELECT sha256 FROM wp1.datasets WHERE key=$1", [d.key])
  ).rows[0];
  if (old?.sha256 === d.sha256) return false;
  await client.query(
    `INSERT INTO wp1.datasets(key,title,filename,theme,unit,note,fields,sha256,row_count) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(key) DO UPDATE SET title=excluded.title,filename=excluded.filename,theme=excluded.theme,unit=excluded.unit,note=excluded.note,fields=excluded.fields,sha256=excluded.sha256,row_count=excluded.row_count,imported_at=now()`,
    [
      d.key,
      d.title,
      d.filename,
      d.theme,
      d.unit,
      d.note,
      JSON.stringify(d.fields),
      d.sha256,
      rows.length,
    ],
  );
  await client.query("DELETE FROM wp1.records WHERE dataset_key=$1", [d.key]);
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    await client.query(
      `INSERT INTO wp1.records(id,dataset_key,source_row,name,state,district,year,latitude,longitude,raw,quality_notes,search_text)
 SELECT x.id,x.dataset_key,x.source_row,x.name,x.state,x.district,x.year,x.latitude,x.longitude,x.raw,x.quality_notes,x.search_text FROM jsonb_to_recordset($1::jsonb) AS x(id uuid,dataset_key text,source_row integer,name text,state text,district text,year text,latitude double precision,longitude double precision,raw jsonb,quality_notes jsonb,search_text text)`,
      [JSON.stringify(chunk)],
    );
  }
  return true;
}
