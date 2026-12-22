import type { NextConfig } from "next";

const API_URL = process.env.API_URL ?? "http://localhost:8080";

const nextConfig: NextConfig = {
  // The browser only talks to this origin, so the session cookie works without CORS.
  rewrites: async () => [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }],
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
