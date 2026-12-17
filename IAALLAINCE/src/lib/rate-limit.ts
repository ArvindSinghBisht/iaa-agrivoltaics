import * as repository from "@/repositories/rate-limit.repository";
import { createHash } from "node:crypto";

import { ApiError } from "./http";

/**
 * Soft client identity for rate buckets.
 * Only TRUSTED_CLIENT_IP_HEADER is trusted for real IPs; spoofable proxy
 * headers are ignored. Without it, bucket by a soft browser fingerprint so
 * one caller cannot starve every visitor via a shared "anonymous" key.
 */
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

export function clientIdentity(req: Request) {
  const header = process.env.TRUSTED_CLIENT_IP_HEADER?.trim();
  if (header) {
    const trusted = parseTrustedClientIp(req.headers.get(header) || "");
    if (trusted) return trusted;
  }
  const ua = req.headers.get("user-agent") || "";
  const lang = req.headers.get("accept-language") || "";
  const ch = req.headers.get("sec-ch-ua") || "";
  return (
    "fp:" +
    createHash("sha256")
      .update(`${ua}\n${lang}\n${ch}`)
      .digest("hex")
      .slice(0, 32)
  );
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
  }
  if (entry.n > limit) throw new ApiError(429, "RATE_LIMIT", message);
}

async function enforceLimit(
  bucket: string,
  limit: number,
  message: string,
) {
  try {
    const r = (await repository.insertOpsApiRateLimits([bucket], undefined))
      .rows[0];
    if (r.requests > limit) throw new ApiError(429, "RATE_LIMIT", message);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    enforceMemoryLimit(bucket, limit, message);
  }
}

export async function publicPlanningLimit(req: Request) {
  if (
    req.method !== "POST" ||
    !new URL(req.url).pathname.includes("/wp2/assessments")
  )
    return;
  const identity = clientIdentity(req);
  await enforceLimit(
    rateBucket("planning", identity),
    Number(process.env.PUBLIC_PLANNING_REQUESTS_PER_MINUTE || 20),
    "Too many planning requests; retry in one minute",
  );
}

/** Throttle anonymous compute POSTs (shading, energy estimate). */
export async function publicComputeLimit(req: Request) {
  if (req.method !== "POST") return;
  const identity = clientIdentity(req);
  await enforceLimit(
    rateBucket("compute", identity),
    Number(process.env.PUBLIC_COMPUTE_REQUESTS_PER_MINUTE || 30),
    "Too many compute requests; retry in one minute",
  );
}
