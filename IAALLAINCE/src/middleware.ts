import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

function flagTrue(value: string | undefined) {
  const v = value?.trim().toLowerCase();
  return v === "true" || v === "1" || v === "yes";
}

function flagFalse(value: string | undefined) {
  const v = value?.trim().toLowerCase();
  return v === "false" || v === "0" || v === "no";
}

function hostedSurface() {
  return !!(
    process.env.CURSOR_APP_ID ||
    process.env.VERCEL ||
    process.env.NODE_ENV === "production"
  );
}

/**
 * Admin API console at /backend is off by default on hosted production.
 * Even with ENABLE_ADMIN_CONSOLE=true, hosted surfaces refuse the console when
 * AUTH_MODE=local unless ALLOW_LOCAL_ADMIN_CONSOLE=true is also set.
 */
export function adminConsoleEnabled() {
  const flag = process.env.ENABLE_ADMIN_CONSOLE;
  if (flagFalse(flag)) return false;

  const hosted = hostedSurface();
  if (!flagTrue(flag)) return !hosted;

  if (!hosted) return true;

  const mode = (process.env.AUTH_MODE || "oidc").trim().toLowerCase();
  if (mode === "local") return flagTrue(process.env.ALLOW_LOCAL_ADMIN_CONSOLE);
  return mode === "oidc";
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (!pathname.startsWith("/backend")) return NextResponse.next();
  if (pathname === "/backend/disabled.html") return NextResponse.next();
  if (adminConsoleEnabled()) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = "/backend/disabled.html";
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/backend", "/backend/:path*"],
};
