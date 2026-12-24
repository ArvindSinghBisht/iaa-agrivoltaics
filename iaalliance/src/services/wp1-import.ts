import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import ExcelJS from "exceljs";
import * as repository from "@/repositories/wp1-data.repository";
const text = (v: unknown) =>
  v === null || v === undefined ? "" : String(v).trim();
const optional = (v: unknown) => text(v) || null;
function number(v: unknown) {
  if (!text(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
export async function importWP1(directory = path.resolve("data/wp1-source")) {
  const manifest = JSON.parse(
    await readFile(path.join(directory, "manifest.json"), "utf8"),
  ) as {
    key: string;
    filename: string;
    title: string;
    theme: string;
    unit: string | null;
    note: string;
  }[];
  const prepared: {
    d: Record<string, unknown>;
    rows: Record<string, unknown>[];
  }[] = [];
  for (const d of manifest) {
    if (path.basename(d.filename) !== d.filename)
      throw new Error("Invalid source filename");
    const bytes = await readFile(path.join(directory, d.filename));
    const book = new ExcelJS.Workbook();
    const sheet = await book.csv.readFile(path.join(directory, d.filename), {
      map: (v) => v,
    });
    const fields = (sheet.getRow(1).values as unknown[])
      .slice(1)
      .map((v, i) => text(v) || "unnamed_" + (i + 1));
    if (new Set(fields).size !== fields.length)
      throw new Error("Duplicate CSV header");
    const rows: Record<string, unknown>[] = [];
    sheet.eachRow((row, index) => {
      if (index === 1) return;
      const raw: Record<string, string> = {};
      fields.forEach((f, i) => (raw[f] = text(row.getCell(i + 1).value)));
      if (Object.values(raw).every((v) => !v)) return;
      let lat = number(raw.latitude),
        lng = number(raw.longitude);
      const notes: string[] = [];
      if (
        lat === null ||
        lng === null ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        if (raw.latitude || raw.longitude)
          notes.push("Invalid or incomplete coordinates; excluded from map.");
        lat = null;
        lng = null;
      }
      if (!("latitude" in raw))
        notes.push("Coordinates not supplied; table-only record.");
      if (raw.location_accuracy)
        notes.push("Coordinate accuracy: " + raw.location_accuracy);
      if (raw.data_quality_notes) notes.push(raw.data_quality_notes);
      if (raw.is_demo === "true")
        notes.push("Source identifies this as a demo site.");
      if (raw.is_dummy === "true")
        notes.push(
          "DUMMY DATA: State-level estimate derived from national figures for filter testing. Safe to remove later.",
        );
      if (d.key === "irrigation-typology") notes.push(d.note);
      if (d.key === "egg-production") {
        const a = number(raw.deshi_production_lakh),
          b = number(raw.improved_production_lakh),
          c = number(raw.total_production_lakh);
        if (
          a !== null &&
          b !== null &&
          c !== null &&
          Math.abs(a + b - c) > 0.02
        )
          notes.push(
            "Source total differs from deshi + improved components; original values retained.",
          );
      }
      const hash = createHash("sha256")
        .update(d.key + ":" + index)
        .digest("hex");
      const id =
        hash.slice(0, 8) +
        "-" +
        hash.slice(8, 12) +
        "-5" +
        hash.slice(13, 16) +
        "-a" +
        hash.slice(17, 20) +
        "-" +
        hash.slice(20, 32);
      const name =
        raw.name ||
        raw.project_name ||
        ((raw.crop_name || raw.season_name)
          ? [raw.crop_name, raw.season_name, raw.agricultural_year]
              .filter(Boolean)
              .join(" · ")
          : "") ||
        (raw.source_district && raw.agricultural_year
          ? raw.source_district + " · " + raw.agricultural_year
          : "") ||
        raw.source_district ||
        raw.source_state ||
        raw.state_name ||
        d.title;
      rows.push({
        id,
        dataset_key: d.key,
        source_row: index,
        name,
        state: optional(raw.state_name || raw.source_state || raw.area_name),
        district: optional(raw.source_district || raw.city_town || raw.city),
        year: optional(
          raw.year ||
            raw.agricultural_year ||
            raw.start_year ||
            (raw.observed_at ? raw.observed_at.slice(0, 4) : ""),
        ),
        latitude: lat,
        longitude: lng,
        raw,
        quality_notes: notes,
        search_text: Object.values(raw).join(" ").toLowerCase(),
      });
    });
    prepared.push({
      d: {
        ...d,
        fields,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      },
      rows,
    });
  }
  return repository.transaction(async (client) => {
    const result = [];
    for (const p of prepared)
      result.push({
        key: p.d.key,
        records: p.rows.length,
        changed: await repository.importDataset(client, p.d, p.rows),
      });
    return result;
  });
}
