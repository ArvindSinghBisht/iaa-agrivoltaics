import {
  adminConfigured,
  passwordAdminAuthAllowed,
  verifyCredentials,
  mintSession,
  sessionCookie,
} from "../../../../lib/admin-auth.js";
import { ApiError } from "@/lib/http";
import {
  publicAdminLoginLimit,
  rateLimitCookieHeader,
} from "@/lib/rate-limit";
import { adminConsoleEnabled } from "@/lib/admin-console";

export const dynamic = "force-dynamic";

function assertSameSiteMutation(request) {
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return true;
  if (site) return false;
  const origin = request.headers.get("origin");
  return Boolean(origin && origin !== "null");
}

function withRateCookie(request, response) {
  const cookie = rateLimitCookieHeader(request);
  if (cookie) response.headers.append("set-cookie", cookie);
  return response;
}

export async function POST(request) {
  if (!adminConsoleEnabled() || !passwordAdminAuthAllowed()) {
    return withRateCookie(
      request,
      Response.json(
        { ok: false, error: "not_available" },
        { status: 404, headers: { "cache-control": "private, no-store" } },
      ),
    );
  }
  if (!assertSameSiteMutation(request)) {
    return withRateCookie(
      request,
      Response.json(
        { ok: false, error: "forbidden" },
        { status: 403, headers: { "cache-control": "private, no-store" } },
      ),
    );
  }
  if (!adminConfigured()) {
    return withRateCookie(
      request,
      Response.json(
        { ok: false, error: "not_configured" },
        { status: 503, headers: { "cache-control": "private, no-store" } },
      ),
    );
  }
  try {
    await publicAdminLoginLimit(request);
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) {
      return withRateCookie(
        request,
        Response.json(
          { ok: false, error: "rate_limited" },
          {
            status: 429,
            headers: {
              "cache-control": "private, no-store",
              "retry-after": "60",
            },
          },
        ),
      );
    }
    throw error;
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
    return withRateCookie(
      request,
      Response.json(
        { ok: false, error: "invalid" },
        { status: 401, headers: { "cache-control": "private, no-store" } },
      ),
    );
  }
  const user = String(username || "").trim();
  const token = mintSession(user);
  if (!token) {
    return withRateCookie(
      request,
      Response.json(
        { ok: false, error: "not_configured" },
        { status: 503, headers: { "cache-control": "private, no-store" } },
      ),
    );
  }
  return withRateCookie(
    request,
    Response.json(
      { ok: true, user },
      {
        status: 200,
        headers: {
          "cache-control": "private, no-store",
          "set-cookie": sessionCookie(token),
        },
      },
    ),
  );
}
