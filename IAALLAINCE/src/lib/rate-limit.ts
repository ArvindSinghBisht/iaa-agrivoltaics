import * as repository from "@/repositories/rate-limit.repository";
import { createHash } from "node:crypto";

import { ApiError } from "./http";

/** Soft client identity for rate buckets when no trusted proxy header is set. */
export function clientIdentity(req: Request) {
  const header = process.env.TRUSTED_CLIENT_IP_HEADER?.trim();
  if (header) {
    const trusted = req.headers.get(header)?.trim();
    if (trusted) return trusted.slice(0, 200);
  }
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = req.headers.get("x-real-ip")?.trim();
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  return (forwarded || realIp || cf || "unknown").slice(0, 200);
}

export async function publicPlanningLimit(req: Request) {
  if (
    req.method !== "POST" ||
    !new URL(req.url).pathname.includes("/wp2/assessments")
  )
    return;
  const identity = clientIdentity(req);
  const bucket =
    "planning:" +
    createHash("sha256").update(identity).digest("hex");
  const r = (await repository.insertOpsApiRateLimits([bucket], undefined))
    .rows[0];
  if (
    r.requests > Number(process.env.PUBLIC_PLANNING_REQUESTS_PER_MINUTE || 60)
  )
    throw new ApiError(
      429,
      "RATE_LIMIT",
      "Too many planning requests; retry in one minute",
    );
}
