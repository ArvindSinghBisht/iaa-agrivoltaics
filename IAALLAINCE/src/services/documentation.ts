import { openApiDocument } from "@/repositories/documentation.repository";

/** Paths that must not appear in the unauthenticated OpenAPI document. */
function isSensitiveOpenApiPath(path: string) {
  return (
    path.startsWith("/admin") ||
    path.startsWith("/manage") ||
    path.startsWith("/internal") ||
    path.startsWith("/users") ||
    path.startsWith("/auth/sessions") ||
    path.startsWith("/auth/password") ||
    path.startsWith("/auth/profile") ||
    path.startsWith("/auth/refresh") ||
    path.startsWith("/auth/logout") ||
    path.startsWith("/files") ||
    path.startsWith("/notifications") ||
    path.startsWith("/queries") ||
    path.startsWith("/project") ||
    path.startsWith("/returns") ||
    path.startsWith("/wp2") ||
    path.startsWith("/wp3")
  );
}

function publicOpenApiDocument(doc: Record<string, unknown>) {
  const sourcePaths =
    doc.paths && typeof doc.paths === "object"
      ? (doc.paths as Record<string, unknown>)
      : {};
  const paths: Record<string, unknown> = {};
  for (const [path, operations] of Object.entries(sourcePaths)) {
    if (isSensitiveOpenApiPath(path)) continue;
    paths[path] = operations;
  }
  return {
    ...doc,
    info: {
      ...((doc.info as Record<string, unknown>) || {}),
      description:
        "Public IAA portal API surface. Administrative and authenticated routes are omitted from this document.",
    },
    paths,
  };
}

export function apiIndex() {
  const consoleEnabled =
    process.env.ENABLE_ADMIN_CONSOLE?.trim().toLowerCase() === "true" ||
    process.env.ENABLE_ADMIN_CONSOLE?.trim() === "1";
  return {
    service: "IAA portal backend",
    version: "0.5.0",
    modules: ["wp1", "health"],
    openapi: "/api/v1/openapi",
    ...(consoleEnabled ? { administration: "/backend/", login: "/api/v1/auth/login" } : {}),
    health: "/api/v1/health",
    readiness: "/api/v1/ready",
  };
}

export async function specification() {
  const doc = (await openApiDocument()) as Record<string, unknown>;
  return publicOpenApiDocument(doc);
}
