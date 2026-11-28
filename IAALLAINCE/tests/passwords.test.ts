import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hashPassword,
  verifyPassword,
} from "../src/infrastructure/security/password";
test("Passwords are salted, one-way encoded and malformed hashes fail closed", async () => {
  const a = await hashPassword("AnExamplePassword-123"),
    b = await hashPassword("AnExamplePassword-123");
  assert.notEqual(a, b);
  assert.ok(await verifyPassword("AnExamplePassword-123", a));
  assert.equal(await verifyPassword("wrong", a), false);
  assert.equal(await verifyPassword("anything", "malformed"), false);
});
