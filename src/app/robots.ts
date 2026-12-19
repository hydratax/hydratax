import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

const SITE = siteUrl();

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/dashboard",
          "/clients",
          "/settings",
          "/admin",
          "/filings",
          "/checkout",
          "/company/",
          "/companies/",
          "/companies-house/",
        ],
      },
    ],
    sitemap: [`${SITE}/sitemap.xml`],
    host: SITE,
  };
}
