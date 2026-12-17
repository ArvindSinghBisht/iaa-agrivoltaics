import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Admin API console at /backend is off by default on hosted production
 * surfaces. Set ENABLE_ADMIN_CONSOLE=true to expose it deliberately.
 */
export function adminConsoleEnabled() {
  const flag = process.env.ENABLE_ADMIN_CONSOLE?.trim().toLowerCase();
  if (flag === "true" || flag === "1" || flag === "yes") return true;
  if (flag === "false" || flag === "0" || flag === "no") return false;
  if (
    process.env.CURSOR_APP_ID ||
    process.env.VERCEL ||
    process.env.NODE_ENV === "production"
  ) {
    return false;
  }
  return true;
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
