import * as repository from "@/repositories/public-data.repository";
import { z } from "zod";

import { withGisSchema } from "@/lib/gis-schema";
import { publicPageQuery, uuid, ApiError } from "@/lib/http";
import {
  pickAllowed,
  PUBLIC_FIELD_ALLOW,
  redactMapFeature,
  redactProjectRow,
  scrubPublicText,
} from "@/lib/public-redaction";

export const nearbyQuery = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce.number().positive().max(50).default(10),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

function redactAreaRow(row: Record<string, unknown>) {
  return pickAllowed(row, new Set(["id", "code_system", "code", "name", "level", "parent_id"]));
}

function redactDatasetRow(row: Record<string, unknown>) {
  return pickAllowed(row, PUBLIC_FIELD_ALLOW);
}

export async function nearby(params: Record<string, string>) {
  const p = nearbyQuery.parse(params);
  return withGisSchema(async () => {
    const out = await repository.selectSession(
      [p.lon, p.lat, p.radiusKm * 1000, p.limit],
      undefined,
    );
    return {
      data: out.rows.map((row) =>
        redactMapFeature(row as Record<string, unknown>),
      ),
      meta: {
        distanceMethod: "geodesic_straight_line",
        radiusKm: p.radiusKm,
        limit: p.limit,
        coverage:
          "Only approved public records with coordinates. Empty does not mean no facility exists.",
        truncated: out.rows.length === p.limit,
      },
    };
  });
}
export async function features(params: Record<string, string>) {
  const p = publicPageQuery
    .extend({
      kind: z.enum(["feeder", "facility", "substation", "project"]).optional(),
      areaId: uuid.optional(),
    })
    .parse(params);
  return withGisSchema(async () => {
    const out = await repository.selectSession2(
      [p.q, p.kind ?? null, p.areaId ?? null, p.limit, p.offset],
      undefined,
    );
    return {
      type: "FeatureCollection",
      features: out.rows.map(({ geometry, ...properties }) => {
        const redacted = redactMapFeature(properties as Record<string, unknown>);
        return {
          type: "Feature",
          geometry,
          properties: redacted,
        };
      }),
      meta: { ...p, missingGeometryIncluded: true },
    };
  });
}
export async function projects(params: Record<string, string>) {
  const p = publicPageQuery
    .extend({
      areaId: uuid.optional(),
      status: z
        .enum([
          "planned",
          "pilot",
          "construction",
          "operational",
          "inactive",
          "closed",
        ])
        .optional(),
    })
    .parse(params);
  return withGisSchema(async () => {
    const out = await repository.selectProjectPublicRegistry(
      [p.q, p.areaId ?? null, p.status ?? null, p.limit, p.offset],
      undefined,
    );
    return {
      data: out.rows.map((row) =>
        redactProjectRow(row as Record<string, unknown>),
      ),
      meta: p,
    };
  });
}
export async function demoProject() {
  return withGisSchema(async () => {
    const out = await repository.selectProjectProjects([], undefined);
    if (!out.rowCount)
      throw new ApiError(
        404,
        "NOT_FOUND",
        "Illustrative WP1 project is not seeded in this development database",
      );
    const base = redactProjectRow(out.rows[0] as Record<string, unknown>);
    return {
      data: {
        ...base,
        illustrative_only: true,
        publicly_released: false,
        review_status: "draft",
        ownership: "Illustrative only",
        generation: null,
        yield: null,
        baseline: null,
        livestock: null,
      },
    };
  });
}
export async function projectPublic(id: string) {
  uuid.parse(id);
  return withGisSchema(async () => {
    const r = await repository.selectProjectPublicRegistry2([id], undefined);
    if (!r.rowCount)
      throw new ApiError(404, "NOT_FOUND", "No public project release");
    return {
      data: r.rows.map((row) =>
        redactProjectRow(row as Record<string, unknown>),
      ),
    };
  });
}
export async function areas(params: Record<string, string>) {
  const p = publicPageQuery
    .extend({
      parentId: uuid.optional(),
      level: z
        .enum([
          "country",
          "state",
          "district",
          "subdistrict",
          "village",
          "city",
        ])
        .optional(),
    })
    .parse(params);
  return withGisSchema(async () => ({
    data: (
      await repository.selectGeoAreas(
        [p.q, p.parentId ?? null, p.level ?? null, p.limit, p.offset],
        undefined,
      )
    ).rows.map((row) => {
      const next = redactAreaRow(row as Record<string, unknown>);
      if (typeof next.name === "string") next.name = scrubPublicText(next.name);
      return next;
    }),
  }));
}
export async function datasets() {
  return withGisSchema(async () => ({
    data: (await repository.selectDataDatasets([], undefined)).rows.map((row) =>
      redactDatasetRow(row as Record<string, unknown>),
    ),
  }));
}
