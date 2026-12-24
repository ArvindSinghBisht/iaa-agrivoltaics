import { z } from "zod";
import { InfrastructureError } from "@/lib/errors";

const postgresUrl = z
  .string()
  .url()
  .refine((v) => {
    try {
      return ["postgres:", "postgresql:"].includes(new URL(v).protocol);
    } catch {
      return false;
    }
  });

const databaseSchema = z.object({
  DATABASE_URL: postgresUrl,
  DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(5),
  DB_QUERY_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(120000)
    .default(15000),
});

/**
 * Resolve the runtime Postgres URL.
 * Some hosted platforms reserve DATABASE_URL for platform DBs, so the same Neon
 * pooled connection used on Vercel can be supplied as IAA_DATABASE_URL.
 */
export function resolveDatabaseUrl() {
  return (
    process.env.DATABASE_URL?.trim() ||
    process.env.IAA_DATABASE_URL?.trim() ||
    ""
  );
}

/** Lazy server-only validation allows health/build to work without database credentials. */
export function databaseEnvironment() {
  const result = databaseSchema.safeParse({
    ...process.env,
    DATABASE_URL: resolveDatabaseUrl(),
  });
  if (!result.success)
    throw new InfrastructureError(
      "DATABASE_NOT_CONFIGURED",
      "Database configuration is missing or invalid",
    );
  return result.data;
}
