import type { MetadataRoute } from "next";

export const revalidate = 86_400;

/**
 * Company directory sitemap disabled to stop crawler/scraper compute burn on Netlify.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return [];
}
