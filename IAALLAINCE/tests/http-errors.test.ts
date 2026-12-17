import { test } from "node:test";
import assert from "node:assert/strict";
import { InfrastructureError } from "../src/lib/errors";
import { withGisSchema } from "../src/lib/gis-schema";
import { handle } from "../src/lib/http";

test("Missing PostgreSQL relations map to FEATURE_UNAVAILABLE instead of 500", async () => {
  const res = await handle(async () => {
    const err = Object.assign(new Error('relation "geo.areas" does not exist'), {
      code: "42P01",
    });
    throw err;
  });
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.error.code, "FEATURE_UNAVAILABLE");
});

test("withGisSchema converts missing relations into InfrastructureError", async () => {
  await assert.rejects(
    () =>
      withGisSchema(async () => {
        throw Object.assign(new Error('relation "geo.areas" does not exist'), {
          code: "42P01",
        });
      }),
    (error: unknown) =>
      error instanceof InfrastructureError &&
      error.code === "FEATURE_UNAVAILABLE",
  );
});
