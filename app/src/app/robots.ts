import type { MetadataRoute } from "next";
import { getPlatformConfig } from "@/lib/platform/config";
import { hostOrigin } from "@/lib/seo";
import { indexable } from "@/lib/seo-urls";

export const dynamic = "force-dynamic";

/**
 * Search engines and assistants are all welcome on the public pages. The assistants are named because some of them,
 * and some site checkers, look for their own name; the rules are the same for everyone.
 */
const EVERYONE = ["*", "Googlebot", "Google-Extended", "Bingbot", "Applebot", "Applebot-Extended", "OAI-SearchBot", "GPTBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User", "meta-externalagent", "facebookexternalhit", "Amazonbot", "CCBot"];

/**
 * Private pages are not listed here: they answer "noindex" themselves, which a search engine can only see
 * if it may open them. /demo/ is closed because opening it signs the visitor in.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  if (!indexable(await getPlatformConfig())) return { rules: { userAgent: "*", disallow: "/" } };
  return { rules: { userAgent: EVERYONE, allow: ["/", "/api/platform/logo"], disallow: ["/api/", "/demo/", "/switch/"] }, sitemap: `${(await hostOrigin()).origin}/sitemap.xml` };
}
