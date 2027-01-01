import { createHash } from "node:crypto";
import { visible } from "@/lib/help";
import type { PlatformConfig } from "@/lib/platform/config";
import { inLang, SITE_PAGES, sitePath } from "@/lib/seo-paths";

/** The program's address, the sales page's address, and every public page of each. No request needed: the worker uses it too. */
export const siteUrl = () => (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const marketingUrl = () => (process.env.SITE_URL ?? "").replace(/\/$/, "");
/** Only the real site is offered to search engines, and only while the platform admin leaves it on. */
export const indexable = (cfg: Pick<PlatformConfig, "seo">) => cfg.seo.index && /^https:\/\/(?!localhost|127\.)/.test(siteUrl());

/** A page of the sales site, whole. Without an address of its own (a test machine) it lives on the program's. */
export const siteAddress = (path: string, lang: string) => (marketingUrl() ? `${marketingUrl()}${sitePath(path, lang)}` : `${siteUrl()}${path === "/" ? inLang("/site", lang) : sitePath(path, lang)}`);

export type PublicPage = { ar: string; en: string; at?: string | null };
export function publicPages(cfg: PlatformConfig, host: "app" | "site"): PublicPage[] {
  if (!indexable(cfg)) return [];
  if (host === "site") return marketingUrl() ? ["/", ...SITE_PAGES].map((p) => ({ ar: siteAddress(p, "ar"), en: siteAddress(p, "en") })) : [];
  const l = cfg.legal;
  return [
    { path: "/login" }, { path: "/help" }, { path: "/developers" },
    { path: "/legal/data-deletion", at: null },
    ...(l.privacyAr || l.privacyEn ? [{ path: "/legal/privacy", at: l.privacyUpdated }] : []),
    ...(l.termsAr || l.termsEn ? [{ path: "/legal/terms", at: l.termsUpdated }] : []),
    ...visible(false).map((a) => ({ path: `/help/${a.slug}` })),
  ].map((p: { path: string; at?: string | null }) => ({ ar: `${siteUrl()}${p.path}`, en: `${siteUrl()}${inLang(p.path, "en")}`, at: p.at }));
}

/** IndexNow (Bing, and what is built on it): proves a request is ours by a file at the site's root. */
export const indexNowKey = () => createHash("sha256").update(`indexnow:${process.env.BETTER_AUTH_SECRET ?? ""}`).digest("hex").slice(0, 32);
