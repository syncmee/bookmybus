import type { NextConfig } from "next";

// The browser always talks to this origin (same-origin per the frontend brief).
// In dev/standalone, Next proxies /api/v1 to the FastAPI service so no CORS is
// involved and cookies stay first-party. With mock mode on, requests never
// leave Next (see src/lib/api).
const API_PROXY_ORIGIN = process.env.API_PROXY_ORIGIN ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  devIndicators: false,
  turbopack: {
    // The optional server tooling at repository root has a separate lockfile.
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
  async rewrites() {
    // Keep in sync with docs/openapi.json. Unknown paths stay on the web server.
    const routes = [
      "auth/login", "auth/logout", "auth/me", "auth/register",
      "cities", "trips", "trips/:id", "trips/:id/seats",
      "holds", "holds/:id", "holds/:id/release",
      "bookings", "bookings/:id", "bookings/:id/cancel", "bookings/:id/ticket",
    ];
    return routes.map((route) => ({
      source: `/api/v1/${route.replace(":id", ":id([a-zA-Z0-9_-]+)")}`,
      destination: `${API_PROXY_ORIGIN}/api/v1/${route}`,
    }));
  },
};

export default nextConfig;
