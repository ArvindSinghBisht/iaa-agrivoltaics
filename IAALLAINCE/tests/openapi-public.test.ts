import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PUBLIC_OPENAPI_PATHS,
  specification,
} from "../src/services/documentation";

test("Public OpenAPI only lists the allowlisted portal paths", async () => {
  const doc = (await specification()) as {
    info: { title: string };
    paths: Record<string, unknown>;
    components?: unknown;
  };
  assert.match(doc.info.title, /public portal/i);
  assert.equal(doc.components, undefined);
  const keys = Object.keys(doc.paths);
  assert.ok(keys.length > 0);
  for (const path of keys) assert.ok(PUBLIC_OPENAPI_PATHS.has(path), path);
  assert.ok(!keys.some((p) => p.includes("admin")));
  assert.ok(!keys.some((p) => p.includes("auth")));
  assert.ok(!keys.some((p) => p.includes("export")));
  assert.ok(!keys.some((p) => p.includes("files")));
  assert.ok(!keys.some((p) => p.startsWith("/wp2")));
  assert.ok(!keys.some((p) => p.startsWith("/manage")));
});
