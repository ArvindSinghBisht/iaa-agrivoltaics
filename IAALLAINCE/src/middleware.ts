import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { adminConsoleEnabled } from "@/lib/admin-console";

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const adminSurface =
    pathname.startsWith("/backend") || pathname.startsWith("/api/admin");
  if (!adminSurface) return NextResponse.next();
  if (pathname === "/backend/disabled.html") return NextResponse.next();
  if (adminConsoleEnabled()) return NextResponse.next();
  if (pathname.startsWith("/api/admin")) {
    return NextResponse.json(
      { ok: false, error: "not_available" },
      { status: 404, headers: { "cache-control": "private, no-store" } },
    );
  }
  const url = request.nextUrl.clone();
  url.pathname = "/backend/disabled.html";
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/backend", "/backend/:path*", "/api/admin/:path*"],
};
