import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import pg from "pg";

const url = process.env.DATABASE_URL?.trim() ?? "";
if (!url) {
  console.log("sync-wp1: DATABASE_URL unset; skip");
  process.exit(0);
}

const force = process.argv.includes("--force");
const directory = path.resolve("data/wp1-source");

function parseCsv(input) {
  const s = input.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell === "") {
      quoted = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (quoted) throw new Error("Unclosed quoted CSV cell");
  if (row.length || cell) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}

const text = (v) => (v === null || v === undefined ? "" : String(v).trim());
const optional = (v) => text(v) || null;
const num = (v) => {
  const s = text(v);
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

function deterministicId(key, rowIndex) {
  const hash = createHash("sha256")
    .update(`${key}:${rowIndex}`)
    .digest("hex");
  return (
    hash.slice(0, 8) +
    "-" +
    hash.slice(8, 12) +
    "-5" +
    hash.slice(13, 16) +
    "-a" +
    hash.slice(17, 20) +
    "-" +
    hash.slice(20, 32)
  );
}

const manifest = JSON.parse(
  await readFile(path.join(directory, "manifest.json"), "utf8"),
);

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL_UNPOOLED?.trim() || url,
});
await client.connect();

try {
  const tableCheck = await client.query(
    "select to_regclass('wp1.datasets') as datasets, to_regclass('wp1.records') as records",
  );
  if (!tableCheck.rows[0]?.datasets || !tableCheck.rows[0]?.records) {
    console.log("sync-wp1: wp1 tables missing; skip");
    process.exit(0);
  }

  const existingRows = (
    await client.query("select key, filename, sha256, row_count from wp1.datasets")
  ).rows;
  const existingMap = new Map(existingRows.map((r) => [r.key, r]));

  await client.query("begin");
  await client.query(
    "select pg_advisory_xact_lock(hashtext('iaa-wp1-source-import'))",
  );

  const summary = [];
  for (const d of manifest) {
    if (path.basename(d.filename) !== d.filename) {
      throw new Error(`Invalid source filename: ${d.filename}`);
    }
    const existing = existingMap.get(d.key);
    const filenameChanged = existing && existing.filename !== d.filename;
    if (existing && !force && !filenameChanged) {
      summary.push({ key: d.key, status: "skipped", rows: existing.row_count });
      continue;
    }

    const bytes = await readFile(path.join(directory, d.filename));
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    if (existing && existing.sha256 === sha256) {
      summary.push({ key: d.key, status: "unchanged", rows: existing.row_count });
      continue;
    }

    const parsed = parseCsv(bytes.toString("utf8"));
    if (parsed.length < 2) {
      summary.push({ key: d.key, status: "empty", rows: 0 });
      continue;
    }
    const fields = parsed[0].map((v, i) => text(v) || `unnamed_${i + 1}`);
    if (new Set(fields).size !== fields.length) {
      throw new Error(`Duplicate CSV header in ${d.filename}`);
    }

    const rows = [];
    for (let i = 1; i < parsed.length; i++) {
      const line = parsed[i];
      const raw = {};
      fields.forEach((f, idx) => {
        raw[f] = text(line[idx]);
      });
      if (Object.values(raw).every((v) => !v)) continue;

      let lat = num(raw.latitude);
      let lng = num(raw.longitude);
      const notes = [];
      if (
        lat === null ||
        lng === null ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        if (raw.latitude || raw.longitude) {
          notes.push("Invalid or incomplete coordinates; excluded from map.");
        }
        lat = null;
        lng = null;
      }
      if (!("latitude" in raw)) {
        notes.push("Coordinates not supplied; table-only record.");
      }
      if (raw.location_accuracy) {
        notes.push(`Coordinate accuracy: ${raw.location_accuracy}`);
      }
      if (raw.data_quality_notes) {
        notes.push(raw.data_quality_notes);
      }
      if (raw.is_demo === "true") {
        notes.push("Source identifies this as a demo site.");
      }
      if (raw.is_dummy === "true") {
        notes.push(
          "DUMMY DATA: State-level estimate derived from national figures for filter testing. Safe to remove later.",
        );
      }

      const sourceRow = i + 1;
      const name =
        raw.name ||
        raw.project_name ||
        ((raw.crop_name || raw.season_name)
          ? [raw.crop_name, raw.season_name, raw.agricultural_year]
              .filter(Boolean)
              .join(" · ")
          : "") ||
        (raw.source_district && raw.agricultural_year
          ? `${raw.source_district} · ${raw.agricultural_year}`
          : "") ||
        raw.source_district ||
        raw.source_state ||
        raw.state_name ||
        d.title;
      const year = optional(
        raw.year ||
          raw.agricultural_year ||
          raw.start_year ||
          (raw.observed_at ? raw.observed_at.slice(0, 4) : ""),
      );

      rows.push({
        id: deterministicId(d.key, sourceRow),
        dataset_key: d.key,
        source_row: sourceRow,
        name,
        state: optional(raw.state_name || raw.source_state || raw.area_name),
        district: optional(raw.source_district || raw.city_town || raw.city),
        year,
        latitude: lat,
        longitude: lng,
        raw,
        quality_notes: notes,
        search_text: Object.values(raw).join(" ").toLowerCase(),
      });
    }

    await client.query(
      `insert into wp1.datasets(key,title,filename,theme,unit,note,fields,sha256,row_count)
       values($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)
       on conflict(key) do update set
         title=excluded.title, filename=excluded.filename, theme=excluded.theme,
         unit=excluded.unit, note=excluded.note, fields=excluded.fields,
         sha256=excluded.sha256, row_count=excluded.row_count, imported_at=now()`,
      [
        d.key,
        d.title,
        d.filename,
        d.theme,
        d.unit ?? null,
        d.note,
        JSON.stringify(fields),
        sha256,
        rows.length,
      ],
    );
    await client.query("delete from wp1.records where dataset_key=$1", [d.key]);

    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      await client.query(
        `insert into wp1.records(id,dataset_key,source_row,name,state,district,year,latitude,longitude,raw,quality_notes,search_text)
         select x.id,x.dataset_key,x.source_row,x.name,x.state,x.district,x.year,x.latitude,x.longitude,x.raw,x.quality_notes,x.search_text
         from jsonb_to_recordset($1::jsonb) as x(
           id uuid, dataset_key text, source_row integer, name text, state text,
           district text, year text, latitude double precision, longitude double precision,
           raw jsonb, quality_notes jsonb, search_text text
         )`,
        [JSON.stringify(chunk)],
      );
    }
    summary.push({ key: d.key, status: "imported", rows: rows.length });
  }

  const renamed = await client.query(
    `update wp1.records
     set name = district || ' · ' || year
     where dataset_key = 'land-statistics'
       and district is not null
       and year is not null
       and name = year`,
  );
  if (renamed.rowCount > 0) {
    summary.push({ key: "land-statistics", status: "renamed", rows: renamed.rowCount });
  }

  const normState = await client.query(
    `update wp1.records
     set state = 'Dadra and Nagar Haveli and Daman and Diu'
     where state = 'The Dadra & Nagar Haveli and Daman and Diu'`,
  );
  if (normState.rowCount > 0) {
    summary.push({ key: "land-statistics", status: "normalized-state", rows: normState.rowCount });
  }

  const dedupTotals = await client.query(
    `delete from wp1.records r
     where r.dataset_key = 'land-statistics'
       and r.district ~* 'total'
       and exists (
         select 1 from wp1.records o
         where o.dataset_key = 'land-statistics'
           and o.state = r.state
           and o.year = r.year
           and o.id <> r.id
           and o.district !~* 'total'
       )`,
  );
  if (dedupTotals.rowCount > 0) {
    summary.push({ key: "land-statistics", status: "removed-dup-totals", rows: dedupTotals.rowCount });
  }

  const landEntry = manifest.find((m) => m.key === "land-statistics");
  if (landEntry) {
    await client.query(
      `update wp1.datasets d
       set note = $1,
           row_count = (select count(*)::int from wp1.records r where r.dataset_key = d.key)
       where d.key = 'land-statistics'`,
      [landEntry.note],
    );
  }

  await client.query("commit");
  console.log("sync-wp1:", JSON.stringify(summary));
} catch (error) {
  await client.query("rollback").catch(() => undefined);
  throw error;
} finally {
  await client.end();
}
