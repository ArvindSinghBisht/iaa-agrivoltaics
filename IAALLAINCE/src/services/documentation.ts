import { openApiDocument } from "@/repositories/documentation.repository";

import { adminConsoleEnabled } from "@/lib/admin-console";

/** Only public portal and health paths appear in the unauthenticated OpenAPI. */
function isPublicOpenApiPath(path: string) {
  return (
    path === "/health" ||
    path === "/ready" ||
    path.startsWith("/wp1/") ||
    path === "/reference" ||
    path.startsWith("/reference/")
  );
}

function publicOpenApiDocument(doc: Record<string, unknown>) {
  const sourcePaths =
    doc.paths && typeof doc.paths === "object"
      ? (doc.paths as Record<string, unknown>)
      : {};
  const paths: Record<string, unknown> = {};
  for (const [path, operations] of Object.entries(sourcePaths)) {
    if (!isPublicOpenApiPath(path)) continue;
    paths[path] = operations;
  }
  return {
    openapi: doc.openapi,
    info: {
      title: "IAA public portal API",
      version:
        ((doc.info as Record<string, unknown>) || {}).version || "0.5.0",
      description:
        "Public IAA portal API surface. Administrative, auth, and workflow routes are omitted.",
    },
    paths,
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
  const doc = (await openApiDocument()) as Record<string, unknown>;
  return publicOpenApiDocument(doc);
}
