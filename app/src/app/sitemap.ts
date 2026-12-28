import type { MetadataRoute } from "next";
import { visible } from "@/lib/help";
import { getPlatformConfig } from "@/lib/platform/config";
import { indexable, siteUrl } from "@/lib/seo";
import { inLang } from "@/lib/seo-paths";

export const dynamic = "force-dynamic";

/** Every public page in both languages. Written from the help center's own list, so a new article is in it by itself. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const cfg = await getPlatformConfig();
  if (!indexable(cfg)) return [];
  const l = cfg.legal;
  const pages: { path: string; at?: string | null }[] = [
    { path: "/login" }, { path: "/help" }, { path: "/developers" },
    ...(l.privacyAr || l.privacyEn ? [{ path: "/legal/privacy", at: l.privacyUpdated }] : []),
    ...(l.termsAr || l.termsEn ? [{ path: "/legal/terms", at: l.termsUpdated }] : []),
    ...visible(false).map((a) => ({ path: `/help/${a.slug}` })),
  ];
  const u = (p: string, lang: string) => `${siteUrl()}${inLang(p, lang)}`;
  return pages.flatMap((p) => ["ar", "en"].map((lang) => ({ url: u(p.path, lang), ...(p.at ? { lastModified: p.at } : {}), alternates: { languages: { ar: u(p.path, "ar"), en: u(p.path, "en"), "x-default": u(p.path, "ar") } } })));
}
