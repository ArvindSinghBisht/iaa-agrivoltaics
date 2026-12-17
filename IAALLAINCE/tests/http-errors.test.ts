import { test } from "node:test";
import assert from "node:assert/strict";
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
