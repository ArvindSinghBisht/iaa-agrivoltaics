import { InfrastructureError } from "@/lib/errors";

/** Postgres codes for missing schema/table/column on slim hosted DBs. */
export function isMissingGisRelation(error: unknown) {
  const code = (error as { code?: string })?.code;
  return code === "42P01" || code === "3F000" || code === "42703";
}

/**
 * Legacy GIS explorer queries assume the full baseline schema. On Field Atlas
 * hosted DBs that only ship wp1.datasets/records, convert those failures into
 * a controlled 503 instead of an unhandled 500.
 */
export async function withGisSchema<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!isMissingGisRelation(error)) throw error;
    throw new InfrastructureError(
      "FEATURE_UNAVAILABLE",
      "This API feature needs the full GIS schema, which is not provisioned on this database",
    );
  }
}
