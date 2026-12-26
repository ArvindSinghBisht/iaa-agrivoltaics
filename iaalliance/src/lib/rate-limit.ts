import * as repository from "@/repositories/rate-limit.repository";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { ApiError } from "./http";
import { InfrastructureError } from "./errors";

/**
 * Soft client identity for rate buckets.
 *
 * TRUSTED_CLIENT_IP_HEADER is only honored for headers that edge proxies
 * typically *overwrite* with a single client address (not append). That avoids
 * treating a client-supplied X-Forwarded-For chain as a real IP when the proxy
 * is misconfigured. Without a trusted IP, bucket by a soft browser fingerprint.
 */
const OVERWRITE_IP_HEADERS = new Set([
  "x-real-ip",
  "cf-connecting-ip",
  "true-client-ip",
  "fly-client-ip",
]);

function softFingerprint(req: Request) {
  const ua = req.headers.get("user-agent") || "";
  const lang = req.headers.get("accept-language") || "";
  const ch = req.headers.get("sec-ch-ua") || "";
  return createHash("sha256")
    .update(`${ua}\n${lang}\n${ch}`)
    .digest("hex")
    .slice(0, 32);
}

function parseTrustedClientIp(raw: string) {
  /* Proxies append hops; use the rightmost address the trusted proxy wrote. */
  const hops = raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const candidate = hops[hops.length - 1] || "";
  if (
    !/^(?:\d{1,3}(?:\.\d{1,3}){3}|\[?[A-Fa-f0-9:]+\]?)(?::\d+)?$/.test(
      candidate,
    )
  ) {
    return "";
  }
  return candidate.slice(0, 200);
}

const RATE_COOKIE = "iaa_rl";
const rateCookieSecret = randomBytes(32);

function signRateId(id: string) {
  return createHmac("sha256", rateCookieSecret).update(id).digest("base64url");
}

function readCookie(header: string | null, name: string) {
  for (const part of String(header || "").split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return "";
}

/** A browser keeps this cookie, so changing User-Agent does not open a new bucket. */
export function verifiedRateLimitId(req: Request) {
  const raw = readCookie(req.headers.get("cookie"), RATE_COOKIE);
  const dot = raw.lastIndexOf(".");
  if (dot < 16) return "";
  const id = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(id) || !sig) return "";
  const expected = signRateId(id);
  const left = Buffer.from(sig);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return "";
  return id;
}

export function rateLimitCookieHeader(req: Request) {
  if (verifiedRateLimitId(req)) return "";
  const id = randomBytes(16).toString("base64url");
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${RATE_COOKIE}=${id}.${signRateId(id)}; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax${secure}`;
}

export function clientIdentity(req: Request) {
  const cookieId = verifiedRateLimitId(req);
  if (cookieId) return "ck:" + cookieId;

  const header = process.env.TRUSTED_CLIENT_IP_HEADER?.trim().toLowerCase();
  const fp = softFingerprint(req);

  if (header && OVERWRITE_IP_HEADERS.has(header)) {
    const raw = (req.headers.get(header) || "").trim();
    /* Overwrite-style headers must be a single value, not a client-built chain. */
    if (raw && !raw.includes(",")) {
      const ip = parseTrustedClientIp(raw);
      if (ip) return ip;
    }
  }

  if (
    header === "x-forwarded-for" &&
    process.env.TRUSTED_CLIENT_IP_TRUST_FORWARDED === "true"
  ) {
    const ip = parseTrustedClientIp(req.headers.get(header) || "");
    /* Mix fingerprint so a bare spoofed chain cannot monopolize one bucket. */
    if (ip) return `${ip}|${fp}`;
  }

  /* Hosted proxies overwrite a single visitor address. A forwarded chain is
     ignored here because a visitor can set it when the proxy does not. */
  if (process.env.VERCEL) {
    for (const name of ["x-real-ip", "cf-connecting-ip", "true-client-ip"]) {
      const raw = (req.headers.get(name) || "").trim();
      if (!raw || raw.includes(",")) continue;
      const ip = parseTrustedClientIp(raw);
      if (ip) return `${ip}|${fp}`;
    }
  }

  return "fp:" + fp;
}

function rateBucket(prefix: string, identity: string) {
  return (
    prefix +
    ":" +
    createHash("sha256").update(identity).digest("hex")
  );
}

const memoryBuckets = new Map<string, { start: number; n: number }>();

function enforceMemoryLimit(bucket: string, limit: number, message: string) {
  const now = Date.now();
  let entry = memoryBuckets.get(bucket);
  if (!entry || now - entry.start > 60_000) {
    entry = { start: now, n: 0 };
    memoryBuckets.set(bucket, entry);
  }
  entry.n += 1;
  if (memoryBuckets.size > 5000) {
    for (const [key, value] of memoryBuckets) {
      if (now - value.start > 60_000) memoryBuckets.delete(key);
    }
    /* Rotated fingerprints can fill the map inside one minute. Drop the
       oldest buckets so the process memory stays bounded. */
    if (memoryBuckets.size > 5000) {
      const oldest = [...memoryBuckets.entries()].sort(
        (a, b) => a[1].start - b[1].start,
      );
      for (const [key] of oldest.slice(0, memoryBuckets.size - 4000))
        memoryBuckets.delete(key);
    }
  }
  if (entry.n > limit) throw new ApiError(429, "RATE_LIMIT", message);
}

function hostedRateLimitSurface() {
  // Hosted app platforms only — bare NODE_ENV=production (local smoke /
  // private VPS) keeps an in-memory fallback so offline checks still work.
  return !!(process.env.VERCEL || process.env.CURSOR_APP_ID);
}

let lastRateLimitPrune = 0;

async function pruneExpiredRateLimits() {
  const now = Date.now();
  if (now - lastRateLimitPrune < 60_000) return;
  lastRateLimitPrune = now;
  try {
    await repository.deleteExpiredApiRateLimits();
  } catch {
    /* Cleanup is best-effort. A missing DELETE grant must not block requests. */
  }
}

async function enforceLimit(
  bucket: string,
  limit: number,
  message: string,
) {
  try {
    const r = (await repository.insertOpsApiRateLimits([bucket], undefined))
      .rows[0];
    await pruneExpiredRateLimits();
    if (r.requests > limit) throw new ApiError(429, "RATE_LIMIT", message);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // When no database is configured, allow process memory so bundled snapshot
    // routes still serve data on Vercel. If a database IS configured and fails,
    // hosted production still fails closed.
    const dbUnconfigured =
      error instanceof InfrastructureError &&
      error.code === "DATABASE_NOT_CONFIGURED";
    if (hostedRateLimitSurface() && !dbUnconfigured) {
      throw new ApiError(
        503,
        "RATE_LIMIT_UNAVAILABLE",
        "Request limiting is temporarily unavailable; retry shortly",
      );
    }
    enforceMemoryLimit(bucket, limit, message);
  }
}

async function enforceClientAndGlobal(
  prefix: string,
  identity: string,
  clientLimit: number,
  globalLimit: number,
  clientMessage: string,
  globalMessage: string,
) {
  const clientBucket = rateBucket(prefix, identity);
  const globalBucket = rateBucket(prefix + "-global", "all");
  try {
    const rows = (
      await repository.insertOpsApiRateLimitPair([clientBucket, globalBucket])
    ).rows as { bucket: string; requests: number }[];
    await pruneExpiredRateLimits();
    const counts = new Map(rows.map((row) => [row.bucket, row.requests]));
    if ((counts.get(clientBucket) || 0) > clientLimit)
      throw new ApiError(429, "RATE_LIMIT", clientMessage);
    if ((counts.get(globalBucket) || 0) > globalLimit)
      throw new ApiError(429, "RATE_LIMIT", globalMessage);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const dbUnconfigured =
      error instanceof InfrastructureError &&
      error.code === "DATABASE_NOT_CONFIGURED";
    if (hostedRateLimitSurface() && !dbUnconfigured) {
      throw new ApiError(
        503,
        "RATE_LIMIT_UNAVAILABLE",
        "Request limiting is temporarily unavailable; retry shortly",
      );
    }
    enforceMemoryLimit(clientBucket, clientLimit, clientMessage);
    enforceMemoryLimit(globalBucket, globalLimit, globalMessage);
  }
}

/**
 * Throttle planning assessment traffic (token-gated GET/HEAD reads and
 * POST writes under /wp2/assessments). OPTIONS stays unlimited.
 */
export async function publicPlanningLimit(req: Request) {
  if (req.method === "OPTIONS") return;
  const path = new URL(req.url).pathname;
  if (!path.includes("/wp2/assessments")) return;
  const identity = clientIdentity(req);
  await enforceClientAndGlobal(
    "planning",
    identity,
    Number(process.env.PUBLIC_PLANNING_REQUESTS_PER_MINUTE || 20),
    Number(process.env.PUBLIC_PLANNING_GLOBAL_PER_MINUTE || 120),
    "Too many planning requests; retry in one minute",
    "Planning requests are busy; retry in one minute",
  );
}

/**
 * Throttle anonymous compute POSTs (shading, energy estimate, GIS compare).
 * Per-client buckets alone are not enough: soft fingerprints can be rotated, so
 * a shared global ceiling caps total host work each minute.
 */
export async function publicComputeLimit(req: Request) {
  if (req.method !== "POST") return;
  const identity = clientIdentity(req);
  const perClient = Number(
    process.env.PUBLIC_COMPUTE_REQUESTS_PER_MINUTE || 10,
  );
  const globalCap = Number(
    process.env.PUBLIC_COMPUTE_GLOBAL_PER_MINUTE || 90,
  );
  await enforceLimit(
    rateBucket("compute", identity),
    perClient,
    "Too many compute requests; retry in one minute",
  );
  await enforceLimit(
    rateBucket("compute-global", "all"),
    globalCap,
    "Compute capacity is busy; retry in one minute",
  );
}

/**
 * The layout planner recalculates while a value is dragged, so it uses its own
 * ceiling. The arithmetic is small; the tighter compute bucket stays on the
 * heavier public calculations.
 */
export async function publicShadingLimit(req: Request) {
  if (req.method !== "POST") return;
  const identity = clientIdentity(req);
  const perClient = Number(
    process.env.PUBLIC_SHADING_REQUESTS_PER_MINUTE || 180,
  );
  const globalCap = Number(
    process.env.PUBLIC_SHADING_GLOBAL_PER_MINUTE || 600,
  );
  await enforceLimit(
    rateBucket("shading", identity),
    perClient,
    "Too many shade updates; retry in one minute",
  );
  await enforceLimit(
    rateBucket("shading-global", "all"),
    globalCap,
    "Shade updates are busy; retry in one minute",
  );
}

/** Throttle public account login attempts. */
export async function publicAuthLoginLimit(req: Request) {
  if (req.method !== "POST") return;
  const identity = clientIdentity(req);
  await enforceClientAndGlobal(
    "auth-login",
    identity,
    Number(process.env.AUTH_LOGIN_REQUESTS_PER_MINUTE || 20),
    Number(process.env.AUTH_LOGIN_GLOBAL_PER_MINUTE || 60),
    "Too many login attempts; retry in one minute",
    "Sign-in is busy; retry in one minute",
  );
}

/**
 * Throttle heavier public downloads/exports more tightly than normal reads.
 */
export async function publicHeavyReadLimit(req: Request) {
  if (req.method !== "GET" && req.method !== "HEAD") return;
  const identity = clientIdentity(req);
  await enforceClientAndGlobal(
    "public-heavy",
    identity,
    Number(process.env.PUBLIC_HEAVY_READS_PER_MINUTE || 20),
    Number(process.env.PUBLIC_HEAVY_READS_GLOBAL_PER_MINUTE || 200),
    "Too many export or file requests; retry in one minute",
    "Export and file requests are busy; retry in one minute",
  );
}

/**
 * Throttle unauthenticated public GET/HEAD traffic (WP1 dashboard and related).
 * Health and readiness stay unlimited so probes keep working.
 */
export async function publicReadLimit(req: Request) {
  if (req.method !== "GET" && req.method !== "HEAD") return;
  const path = new URL(req.url).pathname;
  if (
    path.endsWith("/health") ||
    path.endsWith("/ready") ||
    path.includes("/api/v1/health") ||
    path.includes("/api/v1/ready")
  )
    return;
  const identity = clientIdentity(req);
  /* Soft fingerprints can be rotated, so a shared ceiling caps public reads. */
  await enforceClientAndGlobal(
    "public-read",
    identity,
    Number(process.env.PUBLIC_READ_REQUESTS_PER_MINUTE || 360),
    Number(process.env.PUBLIC_READ_GLOBAL_PER_MINUTE || 6000),
    "Too many requests; retry in one minute",
    "The atlas is busy; retry in one minute",
  );
}

/** Persist admin login attempts in ops.api_rate_limits when DB is available. */
export async function publicAdminLoginLimit(req: Request) {
  const identity = clientIdentity(req);
  await enforceClientAndGlobal(
    "admin-login",
    identity,
    Number(process.env.ADMIN_LOGIN_REQUESTS_PER_MINUTE || 10),
    Number(process.env.ADMIN_LOGIN_GLOBAL_PER_MINUTE || 30),
    "Too many login attempts; retry in one minute",
    "Admin sign-in is busy; retry in one minute",
  );
}
