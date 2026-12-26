import { authenticate, type Actor } from "@/lib/auth";
import { ApiError, body, handle, response, uuid } from "@/lib/http";
import {
  publicAuthLoginLimit,
  publicComputeLimit,
  publicShadingLimit,
  publicHeavyReadLimit,
  publicPlanningLimit,
  publicReadLimit,
  rateLimitCookieHeader,
} from "@/lib/rate-limit";
export type RequestContext = {
  request: Request;
  params: Record<string, string>;
  query: Record<string, string>;
  actor?: Actor;
  input?: unknown;
  planningToken: string | null;
};
export type Action = (context: RequestContext) => Promise<unknown> | unknown;
export type RouteOptions = {
  access?: "public" | "authenticated" | "planning";
  body?: "json";
  status?: number;
  planningLimit?: boolean;
  computeLimit?: boolean;
  shadingLimit?: boolean;
  loginLimit?: boolean;
  heavyReadLimit?: boolean;
  cacheControl?: string;
};
type NextContext = { params?: Promise<Record<string, string>> };
function loopbackHost(hostname: string) {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname === "::1"
  );
}

function sameSiteOrigin(req: Request, origin: string) {
  const requestUrl = new URL(req.url);
  if (origin === requestUrl.origin) return true;
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const proto = (
    req.headers.get("x-forwarded-proto") ||
    requestUrl.protocol.replace(":", "")
  ).split(",")[0].trim();
  if (host && origin === `${proto}://${host}`) return true;
  try {
    const incoming = new URL(origin);
    if (
      loopbackHost(incoming.hostname) &&
      loopbackHost(requestUrl.hostname) &&
      incoming.port === requestUrl.port &&
      incoming.protocol === requestUrl.protocol
    )
      return true;
    if (host) {
      const hostName = host.split(":")[0];
      const hostPort =
        host.includes(":") && !host.startsWith("[")
          ? host.slice(host.indexOf(":") + 1)
          : requestUrl.port;
      if (
        loopbackHost(incoming.hostname) &&
        loopbackHost(hostName) &&
        (incoming.port || (proto === "https" ? "443" : "80")) ===
          (hostPort || (proto === "https" ? "443" : "80")) &&
        incoming.protocol.replace(":", "") === proto
      )
        return true;
    }
  } catch {
    return false;
  }
  return false;
}

function corsAllowCredentials() {
  const v = process.env.CORS_ALLOW_CREDENTIALS?.trim().toLowerCase();
  return v === "true" || v === "1" || v === "yes";
}

function originHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  const allowed = (process.env.CORS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!origin || sameSiteOrigin(req, origin)) return {};
  /* Published hosting rewrites Host to an internal address, so the browser
   * Origin will not match the request URL. Sec-Fetch-Site is set by the
   * browser and a foreign page cannot mark its request as same-origin. */
  if (req.headers.get("sec-fetch-site") === "same-origin") return {};
  if (!allowed.includes(origin))
    throw new ApiError(
      403,
      "ORIGIN_NOT_ALLOWED",
      "This origin is not allowed by the API",
    );
  /* Cross-origin allowlists default to non-credentialed responses. Cookie /
   * Authorization credentialed CORS needs an explicit CORS_ALLOW_CREDENTIALS. */
  const headers: Record<string, string> = {
    "Access-Control-Allow-Origin": origin,
    Vary: "Origin",
  };
  if (corsAllowCredentials()) {
    headers["Access-Control-Allow-Credentials"] = "true";
  }
  return headers;
}
/** Block cross-site state-changing requests. A missing Sec-Fetch-Site is
 * accepted only when the request still carries an Origin. */
function assertSameSiteMutation(req: Request) {
  if (
    req.method === "GET" ||
    req.method === "HEAD" ||
    req.method === "OPTIONS"
  )
    return;
  const site = req.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return;
  if (site) {
    throw new ApiError(
      403,
      "CROSS_SITE",
      "Cross-site writes are not allowed",
    );
  }
  const origin = req.headers.get("origin");
  if (!origin || origin === "null") {
    throw new ApiError(
      403,
      "CROSS_SITE",
      "Cross-site writes are not allowed",
    );
  }
}

export function route(options: RouteOptions, action: Action) {
  return async (request: Request, context: NextContext = {}) => {
    const output = await handle(async () => {
      assertSameSiteMutation(request);
      const headers = originHeaders(request);
      const actor =
        options.access === "authenticated"
          ? await authenticate(request)
          : undefined;
      const params = (await context.params) ?? {};
      for (const [key, value] of Object.entries(params))
        if (key === "id" || key === "recordId" || key.endsWith("Id"))
          uuid.parse(value);
      if (options.access === "public") await publicReadLimit(request);
      /* Token-gated planning reads/writes share the planning bucket. */
      if (options.access === "planning" || options.planningLimit)
        await publicPlanningLimit(request);
      if (options.computeLimit) await publicComputeLimit(request);
      if (options.shadingLimit) await publicShadingLimit(request);
      if (options.loginLimit) await publicAuthLoginLimit(request);
      if (options.heavyReadLimit) await publicHeavyReadLimit(request);
      let input: unknown;
      if (options.body === "json") {
        const media = request.headers.get("content-type");
        if (media && !media.split(";")[0].includes("json"))
          throw new ApiError(415, "CONTENT_TYPE", "Use application/json");
        input = await body(request);
      }
      const result = await action({
        request,
        params,
        query: Object.fromEntries(new URL(request.url).searchParams),
        actor,
        input,
        planningToken: request.headers.get("x-planning-token"),
      });
      const out =
        result instanceof Response
          ? result
          : response(result, options.status ?? 200);
      for (const [key, value] of Object.entries(headers))
        out.headers.set(key, value);
      if (
        options.cacheControl &&
        request.method === "GET" &&
        out.ok &&
        !(result instanceof Response)
      )
        out.headers.set("Cache-Control", options.cacheControl);
      return out;
    });
    try {
      for (const [key, value] of Object.entries(originHeaders(request)))
        output.headers.set(key, value);
    } catch {
      /* Rejected origins never get access headers. */
    }
    const rateCookie = rateLimitCookieHeader(request);
    if (rateCookie) output.headers.append("set-cookie", rateCookie);
    return output;
  };
}
export function options(request: Request) {
  return handle(async () => {
    const headers = originHeaders(request);
    return new Response(null, {
      status: 204,
      headers: {
        ...headers,
        "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
        "Access-Control-Allow-Headers":
          "Authorization,Content-Type,X-Planning-Token,X-File-Name",
        "Access-Control-Max-Age": "600",
      },
    });
  });
}
