import assert from "node:assert/strict";
import test from "node:test";
import { ApiError } from "../src/lib/http";
import {
  publicReadLimit,
  rateLimitCookieHeader,
} from "../src/lib/rate-limit";
import { assertXlsxArchive } from "../src/services/imports";

test("Public reads share a global ceiling when the browser fingerprint changes", async () => {
  const prev = {
    VERCEL: process.env.VERCEL,
    CURSOR_APP_ID: process.env.CURSOR_APP_ID,
    DATABASE_URL: process.env.DATABASE_URL,
    IAA_DATABASE_URL: process.env.IAA_DATABASE_URL,
    PUBLIC_READ_REQUESTS_PER_MINUTE: process.env.PUBLIC_READ_REQUESTS_PER_MINUTE,
    PUBLIC_READ_GLOBAL_PER_MINUTE: process.env.PUBLIC_READ_GLOBAL_PER_MINUTE,
  };
  try {
    delete process.env.VERCEL;
    delete process.env.CURSOR_APP_ID;
    delete process.env.DATABASE_URL;
    delete process.env.IAA_DATABASE_URL;
    process.env.PUBLIC_READ_REQUESTS_PER_MINUTE = "50";
    process.env.PUBLIC_READ_GLOBAL_PER_MINUTE = "2";
    const hit = (agent: string) =>
      publicReadLimit(
        new Request("http://localhost/api/v1/wp1/dashboard/summary", {
          headers: { "user-agent": agent, "accept-language": "en" },
        }),
      );
    await hit("rate-limit-a");
    await hit("rate-limit-b");
    await assert.rejects(hit("rate-limit-c"), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, 429);
      assert.equal(error.code, "RATE_LIMIT");
      return true;
    });
  } finally {
    for (const [key, value] of Object.entries(prev)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("A signed rate-limit cookie keeps one bucket when the user agent changes", async () => {
  const prev = {
    DATABASE_URL: process.env.DATABASE_URL,
    IAA_DATABASE_URL: process.env.IAA_DATABASE_URL,
    PUBLIC_READ_REQUESTS_PER_MINUTE: process.env.PUBLIC_READ_REQUESTS_PER_MINUTE,
    PUBLIC_READ_GLOBAL_PER_MINUTE: process.env.PUBLIC_READ_GLOBAL_PER_MINUTE,
  };
  try {
    delete process.env.DATABASE_URL;
    delete process.env.IAA_DATABASE_URL;
    process.env.PUBLIC_READ_REQUESTS_PER_MINUTE = "2";
    process.env.PUBLIC_READ_GLOBAL_PER_MINUTE = "50";
    const issued = rateLimitCookieHeader(
      new Request("http://localhost/api/v1/wp1/dashboard/summary"),
    );
    const cookie = issued.split(";")[0];
    const hit = (agent: string) =>
      publicReadLimit(
        new Request("http://localhost/api/v1/wp1/dashboard/summary", {
          headers: {
            cookie,
            "user-agent": agent,
            "accept-language": "en",
          },
        }),
      );
    await hit("cookie-agent-a");
    await hit("cookie-agent-b");
    await assert.rejects(hit("cookie-agent-c"), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, 429);
      return true;
    });
  } finally {
    for (const [key, value] of Object.entries(prev)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("Workbook archives that declare a huge uncompressed size are refused before parsing", () => {
  const bytes = Buffer.alloc(22);
  bytes.writeUInt32LE(0x06054b50, 0);
  bytes.writeUInt16LE(1, 8);
  bytes.writeUInt16LE(1, 10);
  bytes.writeUInt32LE(46, 12);
  bytes.writeUInt32LE(0, 16);
  const directory = Buffer.alloc(46);
  directory.writeUInt32LE(0x02014b50, 0);
  directory.writeUInt32LE(21_000_000, 24);
  assert.throws(
    () => assertXlsxArchive(Buffer.concat([directory, bytes])),
    (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.status, 413);
      return true;
    },
  );
});
