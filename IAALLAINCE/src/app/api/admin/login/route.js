import { createHash } from "node:crypto";
import {
  adminConfigured,
  verifyCredentials,
  mintSession,
  sessionCookie,
} from "../../../../lib/admin-auth.js";

export const dynamic = "force-dynamic";

const LOGIN_WINDOW_MS = 60_000;
const LOGIN_MAX_ATTEMPTS = 10;
/** @type {Map<string, { start: number, n: number }>} */
const loginAttempts = new Map();

function clientKey(request) {
  const trusted = process.env.TRUSTED_CLIENT_IP_HEADER?.trim();
  if (trusted) {
    const value = request.headers.get(trusted)?.trim();
    if (value) return value.slice(0, 200);
  }
  const ua = request.headers.get("user-agent") || "";
  const lang = request.headers.get("accept-language") || "";
  const ch = request.headers.get("sec-ch-ua") || "";
  return (
    "fp:" +
    createHash("sha256")
      .update(`${ua}\n${lang}\n${ch}`)
      .digest("hex")
      .slice(0, 32)
  );
}

function assertSameSiteMutation(request) {
  const site = request.headers.get("sec-fetch-site");
  if (!site || site === "same-origin" || site === "none") return true;
  return false;
}

function allowLoginAttempt(request) {
  const key = clientKey(request);
  const now = Date.now();
  let bucket = loginAttempts.get(key);
  if (!bucket || now - bucket.start > LOGIN_WINDOW_MS) {
    bucket = { start: now, n: 0 };
    loginAttempts.set(key, bucket);
  }
  bucket.n += 1;
  if (loginAttempts.size > 5000) {
    for (const [k, v] of loginAttempts) {
      if (now - v.start > LOGIN_WINDOW_MS) loginAttempts.delete(k);
    }
  }
  return bucket.n <= LOGIN_MAX_ATTEMPTS;
}

export async function POST(request) {
  if (!assertSameSiteMutation(request)) {
    return Response.json(
      { ok: false, error: "forbidden" },
      { status: 403, headers: { "cache-control": "private, no-store" } }
    );
  }
  if (!adminConfigured()) {
    return Response.json(
      { ok: false, error: "not_configured" },
      { status: 503, headers: { "cache-control": "private, no-store" } }
    );
  }
  if (!allowLoginAttempt(request)) {
    return Response.json(
      { ok: false, error: "rate_limited" },
      {
        status: 429,
        headers: {
          "cache-control": "private, no-store",
          "retry-after": "60",
        },
      }
    );
  }
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const username = String(body.username || "");
  const password = String(body.password || "");
  if (!verifyCredentials(username, password)) {
    return Response.json(
      { ok: false, error: "invalid" },
      { status: 401, headers: { "cache-control": "private, no-store" } }
    );
  }
  const user = String(username || "").trim() || "admin";
  const token = mintSession(user);
  if (!token) {
    return Response.json(
      { ok: false, error: "not_configured" },
      { status: 503, headers: { "cache-control": "private, no-store" } }
    );
  }
  return Response.json(
    { ok: true, user },
    {
      status: 200,
      headers: {
        "cache-control": "private, no-store",
        "set-cookie": sessionCookie(token),
      },
    }
  );
}
