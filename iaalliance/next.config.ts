import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL(".", import.meta.url));
const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["exceljs", "unzipper"],
  outputFileTracingRoot: root,
  outputFileTracingIncludes: {
    "/api/v1/wp1/information-layer/**/*": ["./data/*.json"],
    "/api/v1/wp1/information-layer": ["./data/*.json"],
    "/api/v1/wp1/dashboard/**/*": ["./data/*.json"],
    "/api/v1/wp1/dashboard": ["./data/*.json"],
    "/api/v1/openapi": ["./docs/openapi.public.json"],
  },
  async headers() {
    const security = [
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains",
      },
      {
        key: "Content-Security-Policy",
        value: [
          "default-src 'self'",
          "script-src 'self'",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' https://fonts.gstatic.com",
          "img-src 'self' data: blob: https://server.arcgisonline.com https://*.arcgisonline.com",
          "connect-src 'self'",
          "frame-ancestors 'self'",
          "base-uri 'self'",
          "object-src 'none'",
        ].join("; "),
      },
    ];
    return [
      { source: "/:path*", headers: security },
      { source: "/", headers: security },
      {
        source: "/portal/:path*.:ext(js|css|json|svg|png|jpg|webp|woff2)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=300, stale-while-revalidate=86400",
          },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      { source: "/backend", destination: "/backend/index.html" },
      { source: "/portal", destination: "/portal/index.html" },
      { source: "/portal/themes", destination: "/portal/themes/index.html" },
      { source: "/portal/themes/", destination: "/portal/themes/index.html" },
    ];
  },
  turbopack: { root },
};
export default config;
