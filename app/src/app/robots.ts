import type { MetadataRoute } from "next";
import { getPlatformConfig } from "@/lib/platform/config";
import { indexable, siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

/**
 * Private pages are not listed here: they answer "noindex" themselves, which a search engine can only see
 * if it may open them. /demo/ is closed because opening it signs the visitor in.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  if (!indexable(await getPlatformConfig())) return { rules: { userAgent: "*", disallow: "/" } };
  return { rules: { userAgent: "*", allow: ["/", "/api/platform/logo"], disallow: ["/api/", "/demo/", "/switch/"] }, sitemap: `${siteUrl()}/sitemap.xml` };
}
