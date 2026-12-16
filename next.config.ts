import type { NextConfig } from "next";
import {
  securityHeaders,
  serverActionAllowedOrigins,
} from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Local: allow both localhost and 127.0.0.1 so Turbopack HMR /_next assets work.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  async headers() {
    const directoryCdn = [
      {
        key: "Cache-Control",
        // First crawl pays Functions once; Netlify CDN should serve HTML for a day
        // and soft-revalidate for a week (SEO freshness without per-bot SSR).
        value: "public, s-maxage=86400, stale-while-revalidate=604800",
      },
      { key: "CDN-Cache-Control", value: "public, s-maxage=86400, stale-while-revalidate=604800" },
      { key: "Netlify-CDN-Cache-Control", value: "public, s-maxage=86400, durable, stale-while-revalidate=604800" },
    ];
    return [
      {
        source: "/:path*",
        headers: securityHeaders(),
      },
      {
        // Private / dynamic API responses must never be cached by shared
        // caches. (Route handlers may still set stricter values themselves.)
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      { source: "/company/:slug*", headers: directoryCdn },
      { source: "/companies", headers: directoryCdn },
      { source: "/companies/industry/:sic*", headers: directoryCdn },
      { source: "/companies/in/:location*", headers: directoryCdn },
      { source: "/companies-house", headers: directoryCdn },
      { source: "/company/sitemap.xml", headers: directoryCdn },
      { source: "/pricing", headers: directoryCdn },
    ];
  },
  experimental: {
    serverActions: {
      // Exact hosts only. Netlify may set x-forwarded-host to *.netlify.app
      // while Origin is hydratax.uk, which is why the canonical origins are
      // listed explicitly. Deploy previews: set SERVER_ACTIONS_EXTRA_ORIGINS
      // (comma-separated exact hosts) on non-production contexts only.
      allowedOrigins: serverActionAllowedOrigins(),
      bodySizeLimit: "6mb",
    },
  },
};

export default nextConfig;
