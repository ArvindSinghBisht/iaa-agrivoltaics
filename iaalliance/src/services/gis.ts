import * as repository from "@/repositories/gis.repository";
import { z } from "zod";

import { InfrastructureError } from "@/lib/errors";
import { isMissingGisRelation, withGisSchema } from "@/lib/gis-schema";
import { ApiError, pageQuery, uuid } from "@/lib/http";
import { overview } from "@/services/wp1-dashboard";
import {
  pickAllowed,
  publicExportColumns,
  redactAttributes,
  redactObservationRow,
  scrubPublicValue,
} from "@/lib/public-redaction";
import { selectColumns, definition } from "./resources";
const publicVersion = `v.status='approved' AND v.is_current AND v.public_allowed AND NOT v.is_demo AND d.is_active`;
export async function search(params: Record<string, string>) {
  const p = pageQuery.parse(params);
  return withGisSchema(async () => {
    const r = await repository.selectGeoAreas(
      [p.q, p.limit, p.offset],
      undefined,
    );
    return {
      data: r.rows.map((row) =>
        pickAllowed(
          row as Record<string, unknown>,
          new Set(["id", "code_system", "code", "name", "level", "parent_id"]),
        ),
      ),
      meta: p,
    };
  });
}
export async function districtDomain(
  id: string,
  domain: string,
  params: Record<string, string>,
) {
  uuid.parse(id);
  const p = pageQuery.parse(params);
  const tables = {
    crops: "wp1.crop_production",
    land: "wp1.land_statistics",
    irrigation: "wp1.irrigation_statistics",
    environment: "wp1.environment_observations",
  };
  const table = Object.hasOwn(tables, domain)
    ? tables[domain as keyof typeof tables]
    : undefined;
  if (!table)
    throw new ApiError(
      404,
      "DOMAIN_NOT_FOUND",
      "Use crops, land, irrigation or environment",
    );
  return withGisSchema(async () => ({
    data: (
      await repository.selectVId([id, p.limit, p.offset], undefined, [
        selectColumns(table),
        table,
        publicVersion,
      ])
    ).rows.map((row) =>
      redactObservationRow(row as Record<string, unknown>),
    ),
    meta: {
      ...p,
      coverage:
        "Exact-area records. Missing observations are not zero; compare matching units, categories and periods.",
    },
  }));
}
export async function layers() {
  return withGisSchema(async () => ({
    data: (await repository.selectGeoLayers([], undefined, [publicVersion]))
      .rows,
  }));
}
export async function layerFeatures(
  id: string,
  params: Record<string, string>,
) {
  uuid.parse(id);
  const p = pageQuery
    .extend({
      west: z.coerce.number().min(-180).max(180).optional(),
      south: z.coerce.number().min(-90).max(90).optional(),
      east: z.coerce.number().min(-180).max(180).optional(),
      north: z.coerce.number().min(-90).max(90).optional(),
    })
    .parse(params);
  const bbox = [p.west, p.south, p.east, p.north];
  if (
    bbox.some((x) => x !== undefined) &&
    (bbox.some((x) => x === undefined) ||
      p.west! >= p.east! ||
      p.south! >= p.north!)
  )
    throw new ApiError(400, "BBOX", "Provide ordered west,south,east,north");
  return withGisSchema(async () => {
    const r = await repository.selectGeoFeatures(
      [id, p.limit, p.offset, ...bbox.map((x) => x ?? null)],
      undefined,
      [publicVersion],
    );
    return {
      type: "FeatureCollection",
      features: r.rows.map(({ geometry, ...properties }) => {
        const props = properties as Record<string, unknown>;
        return {
          type: "Feature",
          geometry,
          properties: {
            id: props.id,
            attributes: redactAttributes(props.attributes),
          },
        };
      }),
      meta: p,
    };
  });
}
export async function boundary(id: string) {
  uuid.parse(id);
  return withGisSchema(async () => ({
    data: (
      await repository.selectGeoBoundaries([id], undefined, [publicVersion])
    ).rows,
  }));
}

export async function compare(input: unknown) {
  const p = z
    .object({
      areaIds: z.array(uuid).min(2).max(4),
      metricCode: z.string().min(1).max(100),
      categoryCode: z.string().max(100).default(""),
      periodStart: z.iso.date(),
      periodEnd: z.iso.date(),
      unitId: uuid,
    })
    .strict()
    .parse(input);
  let rows: Record<string, unknown>[] = [];
  try {
    rows = (
      await repository.selectVId2(
        [
          p.areaIds,
          p.metricCode,
          p.categoryCode,
          p.periodStart,
          p.periodEnd,
          p.unitId,
        ],
        undefined,
        [publicVersion],
      )
    ).rows as Record<string, unknown>[];
  } catch (error) {
    if (!isMissingGisRelation(error)) throw error;
    // Hosted Field Atlas DBs may omit legacy GIS observation tables.
    return {
      data: p.areaIds.map((areaId) => ({
        areaId,
        status: "unavailable" as const,
        observations: [],
      })),
      meta: {
        ...p,
        coverage:
          "Area comparison needs published environment observations; they are not available in this database.",
      },
    };
  }
  return {
    data: p.areaIds.map((areaId) => ({
      areaId,
      status: rows.some((x) => x.area_id === areaId)
        ? "available"
        : "unavailable",
      observations: rows
        .filter((x) => x.area_id === areaId)
        .map((row) => redactObservationRow(row)),
    })),
    meta: p,
  };
}
export function csvCell(value: unknown) {
  const s =
    value == null
      ? ""
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);
  return '"' + (/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"';
}
export async function exportDataset(
  id: string,
  resource: string,
  params: Record<string, string>,
) {
  uuid.parse(id);
  if (!/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/.test(resource))
    throw new ApiError(
      400,
      "EXPORT_RESOURCE",
      "Choose a version-bound GIS or content resource",
    );
  const d = definition(resource);
  if (d.scope !== "admin" || !d.columns.dataset_version_id)
    throw new ApiError(
      400,
      "EXPORT_RESOURCE",
      "Choose a version-bound GIS or content resource",
    );
  const p = pageQuery.parse(params);
  return withGisSchema(async () => {
    const v = (
      await repository.selectDataDatasetVersions([id], undefined, [publicVersion])
    ).rows[0];
    if (!v)
      throw new ApiError(
        403,
        "EXPORT_NOT_PERMITTED",
        "This version does not permit public export",
      );
    // Scope rows in the same query as the public-release rules so export never
    // returns another version's data even if the permission check is skipped.
    const rows = (
      await repository.selectPublicExport([id, p.limit, p.offset], undefined, [
        selectColumns(resource),
        resource,
        publicVersion,
      ])
    ).rows;
    const columns = publicExportColumns(Object.keys(d.columns));
    const text = [
      columns.map(csvCell).join(","),
      ...rows.map((row) =>
        columns
          .map((k) =>
            csvCell(scrubPublicValue((row as Record<string, unknown>)[k])),
          )
          .join(","),
      ),
    ].join("\r\n");
    return new Response(text, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="iaa-export.csv"',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
        "X-Page-Limit": String(p.limit),
        "X-Page-Offset": String(p.offset),
      },
    });
  });
}
export async function publicProfile(id: string) {
  uuid.parse(id);
  return withGisSchema(async () => {
    const r = (await repository.selectProjectVersions([id], undefined)).rows[0];
    if (!r) throw new ApiError(404, "NOT_FOUND", "No released profile");
    const out: Record<string, unknown> = { project_id: id, version_id: r.id };
    for (const f of r.public_fields)
      if (
        [
          "name",
          "code",
          "area_id",
          "model_id",
          "typology_id",
          "status",
          "capacity_dc_mwp",
          "summary",
          "objective",
          "capacity_ac_mw",
          "site_area_ha",
          "cultivated_area_ha",
          "commissioned_on",
          "ownership_model_id",
          "land_ownership_model_id",
        ].includes(f)
      )
        out[f] = r[f];
    if (r.public_fields.includes("point"))
      out.geometry = (
        await repository.selectProjectVersions2([r.id], undefined)
      ).rows[0].geometry;
    for (const child of [
      "notes",
      "designs",
      "crop_plans",
      "grid_connections",
      "land_uses",
      "partners",
    ])
      if (r.public_fields.includes(child)) {
        const table =
          child === "notes" ? "project.profile_notes" : "project." + child;
        let cols = Object.keys(definition(table).columns).filter(
          (c) =>
            ![
              "id",
              "created_at",
              "project_version_id",
              "approval_file_id",
            ].includes(c),
        );
        if (child === "grid_connections")
          cols = cols.filter(
            (c) =>
              !["connection_code", "tariff_inr_kwh", "tariff_category"].includes(
                c,
              ),
          );
        out[child] = (
          await repository.selectSession2([r.id], undefined, [
            cols,
            table,
            child === "notes" ? "AND visibility='public'" : "",
          ])
        ).rows.map((row) =>
          redactObservationRow(row as Record<string, unknown>),
        );
      }
    if (r.public_fields.includes("documents"))
      out.documents = (
        await repository.selectProjectDocuments([r.id], undefined)
      ).rows.map((row) =>
        pickAllowed(
          row as Record<string, unknown>,
          new Set(["id", "title", "document_type", "file_id", "public_allowed"]),
        ),
      );
    return { data: out };
  });
}
export async function home() {
  try {
    return await withGisSchema(async () => {
      const coverage = (await repository.selectSession3([], undefined)).rows;
      const updates = (
        await repository.selectDataDatasets([], undefined, [publicVersion])
      ).rows;
      return {
        data: { coverage, updates },
        meta: {
          coverage:
            "Counts describe published records only, not total national infrastructure. Livestock facilities require actual source records with that facility type.",
        },
      };
    });
  } catch (error) {
    const unavailable =
      error instanceof InfrastructureError &&
      (error.code === "FEATURE_UNAVAILABLE" ||
        error.code === "DATABASE_NOT_CONFIGURED" ||
        error.code === "DATABASE_UNAVAILABLE");
    if (!unavailable && !isMissingGisRelation(error)) throw error;
    const summary = await overview({});
    return {
      data: {
        coverage: summary.counts.map(
          (row: { dataset_key: string; records: number; mapped: number }) => ({
            kind: row.dataset_key,
            records: row.records,
            mapped: row.mapped,
          }),
        ),
        updates: summary.datasets.map(
          (row: { key: string; title: string }) => ({
            code: row.key,
            title: row.title,
          }),
        ),
      },
      meta: {
        coverage:
          "Counts describe published records only, not total national infrastructure. Livestock facilities require actual source records with that facility type.",
        dataMode: summary.dataMode,
      },
    };
  }
}
