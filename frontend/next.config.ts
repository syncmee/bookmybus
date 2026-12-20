import type { NextConfig } from "next";

// The browser always talks to this origin (same-origin per the frontend brief).
// In dev/standalone, Next proxies /api/v1 to the FastAPI service so no CORS is
// involved and cookies stay first-party. With mock mode on, requests never
// leave Next (see src/lib/api).
const API_PROXY_ORIGIN = process.env.API_PROXY_ORIGIN ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  output: "standalone",
  devIndicators: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${API_PROXY_ORIGIN}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
