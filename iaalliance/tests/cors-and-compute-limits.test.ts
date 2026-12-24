import { test } from "node:test";
import assert from "node:assert/strict";
import { options } from "../src/http/handler";
import { publicComputeLimit } from "../src/lib/rate-limit";
import { ApiError } from "../src/lib/http";

const env = process.env as Record<string, string | undefined>;

function setEnv(key: string, value: string | undefined) {
  if (value === undefined) delete env[key];
  else env[key] = value;
}

test("Allowlisted CORS origins do not enable credentials by default", async () => {
  const prev = {
    CORS_ALLOWED_ORIGINS: env.CORS_ALLOWED_ORIGINS,
    CORS_ALLOW_CREDENTIALS: env.CORS_ALLOW_CREDENTIALS,
  };
  try {
    setEnv("CORS_ALLOWED_ORIGINS", "https://partner.example");
    setEnv("CORS_ALLOW_CREDENTIALS", undefined);
    const res = await options(
      new Request("http://localhost/api/v1/health", {
        method: "OPTIONS",
        headers: { Origin: "https://partner.example" },
      }),
    );
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://partner.example");
    assert.equal(res.headers.get("Access-Control-Allow-Credentials"), null);
  } finally {
    for (const [key, value] of Object.entries(prev)) setEnv(key, value);
  }
});

test("CORS_ALLOW_CREDENTIALS opts into credentialed cross-origin responses", async () => {
  const prev = {
    CORS_ALLOWED_ORIGINS: env.CORS_ALLOWED_ORIGINS,
    CORS_ALLOW_CREDENTIALS: env.CORS_ALLOW_CREDENTIALS,
  };
  try {
    setEnv("CORS_ALLOWED_ORIGINS", "https://partner.example");
    setEnv("CORS_ALLOW_CREDENTIALS", "true");
    const res = await options(
      new Request("http://localhost/api/v1/health", {
        method: "OPTIONS",
        headers: { Origin: "https://partner.example" },
      }),
    );
    assert.equal(res.headers.get("Access-Control-Allow-Credentials"), "true");
  } finally {
    for (const [key, value] of Object.entries(prev)) setEnv(key, value);
  }
});

test("Compute POSTs hit a per-client limit under a low ceiling", async () => {
  const prev = {
    CURSOR_APP_ID: env.CURSOR_APP_ID,
    VERCEL: env.VERCEL,
    PUBLIC_COMPUTE_REQUESTS_PER_MINUTE: env.PUBLIC_COMPUTE_REQUESTS_PER_MINUTE,
    PUBLIC_COMPUTE_GLOBAL_PER_MINUTE: env.PUBLIC_COMPUTE_GLOBAL_PER_MINUTE,
  };
  try {
    setEnv("CURSOR_APP_ID", undefined);
    setEnv("VERCEL", undefined);
    setEnv("PUBLIC_COMPUTE_REQUESTS_PER_MINUTE", "3");
    setEnv("PUBLIC_COMPUTE_GLOBAL_PER_MINUTE", "100");
    const ua = `iaa-compute-test-${Date.now()}`;
    let limited = false;
    for (let i = 0; i < 6; i++) {
      try {
        await publicComputeLimit(
          new Request("http://localhost/api/v1/wp2/estimate-energy", {
            method: "POST",
            headers: { "User-Agent": ua },
          }),
        );
      } catch (error) {
        assert.ok(error instanceof ApiError);
        assert.equal(error.status, 429);
        limited = true;
        break;
      }
    }
    assert.equal(limited, true);
  } finally {
    for (const [key, value] of Object.entries(prev)) setEnv(key, value);
  }
});
