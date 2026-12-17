import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL(".", import.meta.url));
const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  outputFileTracingRoot: root,
  outputFileTracingIncludes: {
    "/api/v1/wp1/information-layer/**/*": ["./data/*.json"],
    "/api/v1/wp1/information-layer": ["./data/*.json"],
    "/api/v1/openapi": ["./docs/openapi.public.json"],
  },
  async headers() {
    const security = [
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Content-Security-Policy",
        value: [
          "frame-ancestors 'self'",
          "base-uri 'self'",
          "object-src 'none'",
        ].join("; "),
      },
    ];
    return [
      { source: "/portal/:path*", headers: security },
      { source: "/backend/:path*", headers: security },
      { source: "/backend", headers: security },
    ];
  },
  async rewrites() {
    return [{ source: "/backend", destination: "/backend/index.html" }];
  },
  turbopack: { root },
};
export default config;
