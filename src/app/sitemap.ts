import type { MetadataRoute } from "next";
import { SUPPORT_ARTICLES, SUPPORT_CATEGORIES } from "@/lib/support-content";
import { BLOG_POSTS } from "@/lib/blog";
import { siteUrl } from "@/lib/site";

const SITE = siteUrl();

export default function sitemap(): MetadataRoute.Sitemap {
  // Note: /companies/*, /company/*, and /companies-house/* are disallowed in robots.ts,
  // so they are intentionally excluded from sitemap.xml to prevent GSC crawl errors.
  const highPriority: Array<{
    path: string;
    priority: number;
    changeFrequency: "daily" | "weekly";
  }> = [
    { path: "", priority: 1, changeFrequency: "daily" },
    {
      path: "/self-assessment-tax-return",
      priority: 1,
      changeFrequency: "daily",
    },
    { path: "/pricing", priority: 0.95, changeFrequency: "weekly" },
    { path: "/blog", priority: 0.9, changeFrequency: "weekly" },
    { path: "/guides/companies-house", priority: 0.85, changeFrequency: "weekly" },
    { path: "/book-demo", priority: 0.85, changeFrequency: "weekly" },
    { path: "/support", priority: 0.75, changeFrequency: "weekly" },
  ];

  const monthly = [
    "/feature-requests",
    "/contact",
    "/create-account",
    "/terms",
    "/privacy",
    "/legal/dpa",
    "/legal/cookies",
    "/legal/security",
    "/legal/sub-processors",
    ...SUPPORT_CATEGORIES.map((c) => `/support/category/${c.id}`),
    ...SUPPORT_ARTICLES.map((a) => `/support/${a.slug}`),
  ];

  const now = new Date();

  return [
    ...highPriority.map(({ path, priority, changeFrequency }) => ({
      url: `${SITE}${path}`,
      lastModified: now,
      changeFrequency,
      priority,
    })),
    ...BLOG_POSTS.map((post) => ({
      url: `${SITE}/blog/${post.slug}`,
      lastModified: new Date(post.updatedAt),
      changeFrequency: "monthly" as const,
      priority: 0.88,
    })),
    ...monthly.map((path) => ({
      url: `${SITE}${path}`,
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.65,
    })),
  ];
}
