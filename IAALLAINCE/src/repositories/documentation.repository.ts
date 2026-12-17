import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** Full internal OpenAPI (local/admin tooling only — not served publicly). */
export async function openApiDocument() {
  return JSON.parse(
    await readFile(join(process.cwd(), "docs", "openapi.json"), "utf8"),
  );
}

/** Minimal unauthenticated portal surface. */
export async function publicOpenApiDocument() {
  return JSON.parse(
    await readFile(join(process.cwd(), "docs", "openapi.public.json"), "utf8"),
  );
}
