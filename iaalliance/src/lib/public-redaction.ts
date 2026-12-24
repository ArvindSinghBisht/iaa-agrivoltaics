/**
 * Allowlist-based redaction for every public WP1 response surface
 * (dashboard and legacy explorer/GIS routes). Prefer omitting fields
 * over blocklisting names.
 */

/** Top-level keys on dashboard/source records.
 * search_text is omitted: it is built from full raw imports and can retain PII. */
export const PUBLIC_RECORD_KEYS = new Set([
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
  "dataset_title",
  "filename",
  "unit",
  "dataset_note",
  "imported_at",
  "distance_km",
]);

/** Keys allowed inside record.raw / feature attributes / export cells. */
export const PUBLIC_FIELD_ALLOW = new Set([
  "code",
  "name",
  "status",
  "is_demo",
  "is_dummy",
  "data_tag",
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
  "capacity_value",
  "capacity_unit_id",
  "capacity_dc_mwp",
  "capacity_ac_mw",
  "phase",
  "sector",
  "agency_name",
  "project_name",
  "project_version_id",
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
  "row_kind",
  "reporting_area_ha",
  "forest_area_ha",
  "non_agricultural_area_ha",
  "barren_area_ha",
  "non_cultivable_total_ha",
  "pasture_area_ha",
  "tree_crop_area_ha",
  "culturable_waste_area_ha",
  "other_uncultivated_total_ha",
  "other_fallow_area_ha",
  "current_fallow_area_ha",
  "fallow_total_ha",
  "net_sown_area_ha",
  "gross_cropped_area_ha",
  "multi_sown_area_ha",
  "wind_power_mw",
  "small_hydro_mw",
  "biomass_power_mw",
  "bagasse_cogeneration_mw",
  "waste_to_energy_mw",
  "discom_name",
  "high_voltage_kv",
  "low_voltage_kv",
  "capacity_mva",
  "loading_pct",
  "observed_at",
  "installation_type",
  "local_area_taluk",
  "capacity_mw_reported",
  "capacity_rating",
  "layout_type",
  "operational_status",
  "start_year",
  "retired_year",
  "as_of_date",
  "surfaced_wbm_km",
  "total_length_km",
  "surfaced_bt_cc_km",
  "surfaced_total_km",
  "unsurfaced_length_km",
  "kind",
  "subtype",
  "area_id",
  "dataset_version_id",
  "reference_start",
  "reference_end",
  "metric_code",
  "category_code",
  "period_start",
  "period_end",
  "unit_id",
  "value",
  "observation_date",
  "mounting_type",
  "title",
  "domain_no",
  "version_label",
  "coverage_notes",
  "limitations",
  "update_frequency",
  "spatial_resolution",
  "source",
  "level",
  "parent_id",
  "code_system",
  "records",
  "mapped",
  "project_id",
  "project_version_id",
  "model_id",
  "typology_id",
  "site_area_ha",
  "cultivated_area_ha",
  "partner_role",
  "organisation_id",
  "crop",
  "season",
  "crop_area_ha",
  "district",
  "state",
]);

/** Top-level keys on wp1.api_map_features / GeoJSON properties. */
export const PUBLIC_MAP_FEATURE_KEYS = new Set([
  "kind",
  "id",
  "name",
  "subtype",
  "area_id",
  "dataset_version_id",
  "reference_start",
  "reference_end",
  "attributes",
  "distance_km",
  "geometry",
]);

/** Top-level keys on public project registry rows. */
export const PUBLIC_PROJECT_KEYS = new Set([
  "project_id",
  "code",
  "project_version_id",
  "name",
  "area_id",
  "model_id",
  "typology_id",
  "status",
  "capacity_dc_mwp",
  "geometry",
  "illustrative_only",
  "publicly_released",
  "review_status",
  "ownership",
  "generation",
  "yield",
  "baseline",
  "livestock",
  "district",
  "state",
  "mounting_type",
  "crop",
  "season",
  "crop_area_ha",
  "site_area_ha",
  "cultivated_area_ha",
]);

const PUBLIC_PII =
  /(?:\+91[\s\-_]*)?0?[6-9]\d{9}|[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g;

const SENSITIVE_NAME =
  /^(?:.*(?:contact|contacts|email|e-mail|phone|mobile|whatsapp|telegram|address|owner|tariff|password|secret|token|aadhaar|aadhar|pan|gstin|bank|account|ifsc|upi|person|staff|officer).*)$/i;

export function scrubPublicText(value: string) {
  return value.replace(PUBLIC_PII, " ").replace(/\s{2,}/g, " ").trim();
}

export function scrubPublicValue(value: unknown): unknown {
  if (typeof value === "string") return scrubPublicText(value);
  if (Array.isArray(value)) return value.map(scrubPublicValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_NAME.test(k)) continue;
      out[k] = scrubPublicValue(v);
    }
    return out;
  }
  return value;
}

function redactPublicTree(value: unknown): unknown {
  if (typeof value === "string") return scrubPublicText(value);
  if (Array.isArray(value)) return value.map(redactPublicTree);
  if (value && typeof value === "object") return redactAttributes(value);
  return value;
}

export function pickAllowed(
  source: Record<string, unknown>,
  allow: Set<string>,
): Record<string, unknown> {
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(source)) {
    if (!allow.has(key)) continue;
    if (SENSITIVE_NAME.test(key)) continue;
    copy[key] = scrubPublicValue(source[key]);
  }
  return copy;
}

export function redactAttributes(value: unknown): Record<string, unknown> {
  let source = value;
  if (typeof source === "string") {
    try {
      source = JSON.parse(source);
    } catch {
      return {};
    }
  }
  if (!source || typeof source !== "object" || Array.isArray(source)) return {};
  const copy = pickAllowed(source as Record<string, unknown>, PUBLIC_FIELD_ALLOW);
  for (const key of Object.keys(copy)) copy[key] = redactPublicTree(copy[key]);
  return copy;
}

/** Keep only allowlisted public fields; omit contact/address and scrub residual PII. */
export function redactPublicRecord<T>(row: T): T {
  if (!row || typeof row !== "object") return row;
  const source = row as Record<string, unknown>;
  const copy = pickAllowed(source, PUBLIC_RECORD_KEYS);
  if ("raw" in source) copy.raw = redactAttributes(source.raw);
  /* Never echo the import search blob publicly. */
  delete copy.search_text;
  if (Array.isArray(copy.quality_notes)) {
    copy.quality_notes = copy.quality_notes
      .filter((note) => typeof note === "string")
      .map((note) => scrubPublicText(note as string));
  }
  return copy as T;
}

export function redactPublicRecords<T>(rows: T[]): T[] {
  return rows.map((row) => redactPublicRecord(row));
}

export function redactMapFeature<T extends Record<string, unknown>>(row: T): T {
  const copy = pickAllowed(row, PUBLIC_MAP_FEATURE_KEYS) as T;
  if ("attributes" in copy) {
    (copy as Record<string, unknown>).attributes = redactAttributes(
      (row as Record<string, unknown>).attributes,
    );
  }
  return copy;
}

export function redactProjectRow<T extends Record<string, unknown>>(row: T): T {
  return pickAllowed(row, PUBLIC_PROJECT_KEYS) as T;
}

/** Extra keys that appear on GIS observation / domain rows. */
const PUBLIC_OBSERVATION_KEYS = new Set([
  ...PUBLIC_FIELD_ALLOW,
  "id",
  "area_id",
  "dataset_version_id",
  "geometry",
  "attributes",
]);

/** Domain/observation rows: allowlist only, scrub residual PII. */
export function redactObservationRow<T extends Record<string, unknown>>(
  row: T,
): T {
  const copy = pickAllowed(row, PUBLIC_OBSERVATION_KEYS);
  if (copy.attributes && typeof copy.attributes === "object") {
    copy.attributes = redactAttributes(copy.attributes);
  }
  return copy as T;
}

/** Public CSV exports: keep allowlisted metric columns only. */
export function publicExportColumns(columns: string[]) {
  return columns.filter(
    (name) =>
      name !== "source_record_id" &&
      !SENSITIVE_NAME.test(name) &&
      PUBLIC_FIELD_ALLOW.has(name),
  );
}
