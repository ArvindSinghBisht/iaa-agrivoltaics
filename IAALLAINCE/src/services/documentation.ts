import { publicOpenApiDocument } from "@/repositories/documentation.repository";

import { adminConsoleEnabled } from "@/lib/admin-console";

/** Strict allowlist mirrored by docs/openapi.public.json. */
export const PUBLIC_OPENAPI_PATHS = new Set([
  "/health",
  "/ready",
  "/wp1/dashboard/summary",
  "/wp1/dashboard/records",
  "/wp1/dashboard/records/{id}",
  "/wp1/dashboard/features",
  "/wp1/dashboard/nearby",
  "/wp1/dashboard/profile",
  "/wp1/dashboard/compare",
  "/wp1/dashboard/shading",
  "/wp1/information-layer",
  "/wp1/information-layer/index",
]);

function assertPublicOnly(doc: Record<string, unknown>) {
  const paths =
    doc.paths && typeof doc.paths === "object"
      ? (doc.paths as Record<string, unknown>)
      : {};
  const filtered: Record<string, unknown> = {};
  for (const [path, operations] of Object.entries(paths)) {
    if (!PUBLIC_OPENAPI_PATHS.has(path)) continue;
    filtered[path] = operations;
  }
  return {
    openapi: doc.openapi ?? "3.1.0",
    info: {
      title: "IAA public portal API",
      version:
        ((doc.info as Record<string, unknown>) || {}).version || "0.5.0",
      description:
        "Unauthenticated portal surface only: health checks and the Field Atlas WP1 dashboard. Administrative, auth, planning, monitoring, export, and file routes are omitted.",
    },
    servers: [{ url: "/api/v1" }],
    paths: filtered,
  };
}

export function apiIndex() {
  return {
    service: "IAA portal backend",
    version: "0.5.0",
    modules: ["wp1", "health"],
    openapi: "/api/v1/openapi",
    ...(adminConsoleEnabled()
      ? { administration: "/backend/", login: "/api/v1/auth/login" }
      : {}),
    health: "/api/v1/health",
    readiness: "/api/v1/ready",
  };
}

export async function specification() {
  // Public route never reads docs/openapi.json (full internal catalog).
  const doc = (await publicOpenApiDocument()) as Record<string, unknown>;
  return assertPublicOnly(doc);
}
