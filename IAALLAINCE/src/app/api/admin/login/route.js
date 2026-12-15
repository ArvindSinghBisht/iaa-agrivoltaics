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
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  const cf = request.headers.get("cf-connecting-ip")?.trim();
  return (forwarded || realIp || cf || "unknown").slice(0, 200);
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
