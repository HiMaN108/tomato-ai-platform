import path from "node:path";
import type { NextConfig } from "next";

const API_URL = process.env.API_URL ?? "http://localhost:8080";

const nextConfig: NextConfig = {
  ...(process.env.STANDALONE === "true" && {
    output: "standalone",
    outputFileTracingRoot: path.resolve(process.cwd(), "../.."),
  }),
  poweredByHeader: false,
  devIndicators: false,
  // Without a proxy such as Caddy in front, model calls pass through the rewrites below. The default limit is 30 s.
  experimental: { proxyTimeout: 120_000 },
  headers: async () => [{
    source: "/:path*",
    headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "same-origin" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
    ],
  }],
  // The browser only talks to this origin, so the session cookie works without CORS.
  rewrites: async () => ["api", "v1"].map((prefix) => ({
    source: `/${prefix}/:path*`,
    destination: `${API_URL}/${prefix}/:path*`,
  })),
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
