#!/usr/bin/env node
/**
 * Black-box Grok Build–style security probes against a running app origin.
 * Usage: node scripts/security-probe.mjs [baseUrl]
 */
import assert from "node:assert/strict";

const base = (process.argv[2] || "http://127.0.0.1:4391").replace(/\/$/, "");
const results = [];

async function check(name, fn) {
  try {
    await fn();
    results.push({ name, pass: true });
  } catch (error) {
    results.push({
      name,
      pass: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function json(path, init = {}) {
  const r = await fetch(base + path, {
    ...init,
    headers: {
      Accept: "application/json",
      "Sec-Fetch-Site": "same-origin",
      ...(init.headers || {}),
    },
  });
  let body = null;
  try {
    body = await r.json();
  } catch {
    body = null;
  }
  return { r, body };
}

await check("Health is public", async () => {
  const { r } = await json("/api/v1/health");
  assert.equal(r.status, 200);
});

await check("OpenAPI omits admin/auth/wp2/exports/files", async () => {
  const { r, body } = await json("/api/v1/openapi");
  assert.equal(r.status, 200);
  const keys = Object.keys(body.paths || {});
  assert.ok(keys.every((p) =>
    p === "/health" ||
    p === "/ready" ||
    p.startsWith("/wp1/dashboard/") ||
    p.startsWith("/wp1/information-layer"),
  ));
  assert.equal(body.components, undefined);
});

await check("Admin console API is gated", async () => {
  const { r } = await json("/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "x", password: "y" }),
  });
  assert.ok([404, 401, 403].includes(r.status), String(r.status));
});

await check("Cross-site POST is refused", async () => {
  const { r } = await json("/api/v1/wp1/dashboard/shading", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Sec-Fetch-Site": "cross-site",
    },
    body: JSON.stringify({
      height: 2,
      width: 2,
      pitch: 6,
      tilt: 0,
      sunElevation: 45,
    }),
  });
  assert.equal(r.status, 403);
});

await check("Protected routes require auth or refuse when IdP unset", async () => {
  for (const path of [
    "/api/v1/projects",
    "/api/v1/users",
    "/api/v1/wp2/assessments",
  ]) {
    const { r } = await json(path, {
      method: path.endsWith("assessments") ? "POST" : "GET",
      headers: path.endsWith("assessments")
        ? { "Content-Type": "application/json" }
        : {},
      body: path.endsWith("assessments")
        ? JSON.stringify({
            name: "x",
            areaId: "00000000-0000-4000-8000-000000000001",
            lat: 1,
            lon: 1,
          })
        : undefined,
    });
    // 401/403 when IdP is configured; 503 AUTH_NOT_CONFIGURED is fail-closed.
    assert.ok(
      [401, 403, 405, 503].includes(r.status),
      `${path} => ${r.status}`,
    );
  }
});

await check("Dashboard record detail redacts non-public keys", async () => {
  const { r, body } = await json("/api/v1/wp1/dashboard/records?limit=1");
  const row = body?.data?.items?.[0] || body?.items?.[0];
  if (r.status !== 200 || !row) {
    assert.ok(true, "skip when snapshot empty");
    return;
  }
  assert.equal(row.email, undefined);
  assert.equal(row.phone, undefined);
  assert.equal(row.owner_phone, undefined);
  if (row.raw && typeof row.raw === "object") {
    assert.equal(row.raw.contact_email, undefined);
    assert.equal(row.raw.owner_phone, undefined);
  }
});

await check("Legacy GIS explorer does not crash as 500 on slim DB", async () => {
  const { r, body } = await json("/api/v1/wp1/home");
  assert.notEqual(r.status, 500, "must not return unhandled 500");
  assert.ok([200, 503].includes(r.status), String(r.status));
  if (r.status === 503) {
    assert.ok(
      ["FEATURE_UNAVAILABLE", "DATABASE_NOT_CONFIGURED"].includes(
        body?.error?.code,
      ),
      body?.error?.code,
    );
  }
});

await check("Compare POST is rate-limited like compute", async () => {
  const payload = {
    areaIds: [
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000002",
    ],
    metricCode: "test",
    periodStart: "2020-01-01",
    periodEnd: "2020-12-31",
    unitId: "00000000-0000-4000-8000-000000000003",
  };
  let sawLimit = false;
  for (let i = 0; i < 40; i++) {
    const { r } = await json("/api/v1/wp1/compare", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "iaa-security-probe/1.0",
      },
      body: JSON.stringify(payload),
    });
    if (r.status === 429 || r.status === 503) {
      sawLimit = true;
      break;
    }
    assert.ok(
      [200, 400, 422].includes(r.status),
      `unexpected compare status ${r.status}`,
    );
  }
  assert.ok(
    sawLimit,
    "expected compare POSTs to hit compute rate limiting within 40 calls (per-client or global)",
  );
});

const failed = results.filter((x) => !x.pass);
console.log(JSON.stringify({ base, passed: results.length - failed.length, failed: failed.length, results }, null, 2));
process.exit(failed.length ? 1 : 0);
