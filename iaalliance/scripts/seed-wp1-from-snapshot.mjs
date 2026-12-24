import { readFile } from "node:fs/promises";
import pg from "pg";

const url = process.env.DATABASE_URL?.trim() ?? "";
if (!url) {
  console.log("seed-wp1: DATABASE_URL unset; skip");
  process.exit(0);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  const existing = await client.query("select count(*)::int as n from wp1.records");
  if (existing.rows[0].n > 0) {
    console.log(`seed-wp1: already has ${existing.rows[0].n} records; skip`);
    process.exit(0);
  }

  const snap = JSON.parse(
    await readFile("data/wp1-dashboard-snapshot.json", "utf8"),
  );
  await client.query("begin");
  for (const d of snap.datasets) {
    await client.query(
      `insert into wp1.datasets(key,title,filename,theme,unit,note,fields,sha256,row_count,imported_at)
       values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10)
       on conflict (key) do update set
         title=excluded.title, filename=excluded.filename, theme=excluded.theme,
         unit=excluded.unit, note=excluded.note, fields=excluded.fields,
         sha256=excluded.sha256, row_count=excluded.row_count, imported_at=excluded.imported_at`,
      [
        d.key,
        d.title,
        d.filename,
        d.theme,
        d.unit ?? null,
        d.note,
        JSON.stringify(d.fields ?? []),
        d.sha256,
        d.row_count ?? 0,
        d.imported_at ?? new Date().toISOString(),
      ],
    );
  }

  const batch = 200;
  for (let i = 0; i < snap.records.length; i += batch) {
    const chunk = snap.records.slice(i, i + batch);
    const values = [];
    const params = [];
    let n = 1;
    for (const r of chunk) {
      values.push(
        `($${n++},$${n++},$${n++},$${n++},$${n++},$${n++},$${n++},$${n++},$${n++},$${n++}::jsonb,$${n++}::jsonb,$${n++})`,
      );
      params.push(
        r.id,
        r.dataset_key,
        r.source_row,
        r.name,
        r.state ?? null,
        r.district ?? null,
        r.year == null ? null : String(r.year),
        r.latitude ?? null,
        r.longitude ?? null,
        JSON.stringify(r.raw ?? {}),
        JSON.stringify(r.quality_notes ?? []),
        r.search_text ?? "",
      );
    }
    await client.query(
      `insert into wp1.records(
         id,dataset_key,source_row,name,state,district,year,latitude,longitude,raw,quality_notes,search_text
       ) values ${values.join(",")}
       on conflict (id) do nothing`,
      params,
    );
  }
  await client.query("commit");
  console.log(`seed-wp1: loaded ${snap.records.length} records`);
} catch (error) {
  await client.query("rollback").catch(() => undefined);
  throw error;
} finally {
  await client.end();
}
