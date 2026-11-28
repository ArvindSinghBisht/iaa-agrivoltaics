import { test } from "node:test";
import assert from "node:assert/strict";
import { databaseEnvironment } from "../src/config/environment";
import { InfrastructureError } from "../src/lib/errors";
test("Missing or invalid database URLs produce a controlled infrastructure error", () => {
  const old = process.env.DATABASE_URL;
  try {
    for (const value of ["", "invalid", "https://example.invalid"]) {
      process.env.DATABASE_URL = value;
      assert.throws(
        () => databaseEnvironment(),
        (e) =>
          e instanceof InfrastructureError &&
          e.code === "DATABASE_NOT_CONFIGURED",
      );
    }
  } finally {
    if (old === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = old;
  }
});
