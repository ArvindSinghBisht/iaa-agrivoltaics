import { z } from "zod";
import { randomUUID } from "node:crypto";
import pino from "pino";
import { readBytes } from "./request-body";
export { ApiError } from "./errors";
import { ApiError, InfrastructureError } from "./errors";
const log = pino({ level: process.env.LOG_LEVEL || "info" });
export async function body(req: Request) {
  const text = (await readBytes(req, 262144)).toString("utf8");
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Provide valid JSON");
  }
}
export function response(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
export async function handle(fn: () => Promise<Response>) {
  const requestId = randomUUID();
  try {
    const r = await fn();
    r.headers.set("X-Request-Id", requestId);
    r.headers.set("X-Content-Type-Options", "nosniff");
    r.headers.set("Referrer-Policy", "no-referrer");
    return r;
  } catch (e) {
    let status = 500,
      code = "INTERNAL_ERROR",
      message = "Request failed";
    if (e instanceof z.ZodError) {
      status = 400;
      code = "VALIDATION_ERROR";
      message = e.issues
        .map((x) => `${x.path.join(".")}: ${x.message}`)
        .join("; ");
    } else if (e instanceof ApiError) {
      ({ status, code, message } = e);
    } else if (e instanceof InfrastructureError) {
      status = 503;
      code = e.code;
      message = e.message;
    } else if (
      e &&
      typeof e === "object" &&
      "code" in e &&
      ["23505", "23503", "23514", "23502", "22P02", "22003"].includes(
        String(e.code),
      )
    ) {
      status = String(e.code) === "23505" ? 409 : 422;
      code = "DATABASE_CONSTRAINT";
      message =
        "Duplicate record, invalid reference, missing field or out-of-range value";
    } else if (
      e &&
      typeof e === "object" &&
      "code" in e &&
      // Slim hosted databases only ship the Field Atlas WP1 tables; legacy GIS
      // explorer routes must not surface as unhandled 500s.
      ["42P01", "3F000", "42703"].includes(String(e.code))
    ) {
      status = 503;
      code = "FEATURE_UNAVAILABLE";
      message =
        "This API feature needs the full GIS schema, which is not provisioned on this database";
    } else
      log.error(
        { requestId, errorType: e instanceof Error ? e.name : "unknown" },
        "API failure",
      );
    const out = response({ error: { code, message, requestId } }, status);
    if (status === 429) out.headers.set("Retry-After", "60");
    out.headers.set("X-Request-Id", requestId);
    return out;
  }
}
export const uuid = z.uuid();
/** Shared list paging. Keep caps tight — public WP1/catalogue reuse this. */
export const pageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(5000).default(0),
  q: z.string().max(150).default(""),
});
/** Stricter paging for anonymous / public catalogue surfaces. */
export const publicPageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(8000).default(0),
  q: z.string().max(150).default(""),
});
