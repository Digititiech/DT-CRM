/**
 * Pages a search engine may show. Arabic lives at the plain address, English under /en (src/proxy.ts).
 * Every other page is closed by default in the root layout: a new page is private until it is listed here.
 */
export const LANG_HEADER = "x-dt-lang";
export const PUBLIC_ROOTS = ["/login", "/site", "/help", "/developers", "/legal"] as const;
export const isPublicPath = (p: string) => PUBLIC_ROOTS.some((r) => p === r || p.startsWith(`${r}/`));
/** The sales site's pages beside its home, at /ar/… and /en/…. A new one needs a folder in src/app/site, its words in site/pages.ts and its path in deploy/Caddyfile; the site map follows. */
export const SITE_PAGES = ["/pricing", "/features", "/integrations"] as const;
export type SitePage = (typeof SITE_PAGES)[number];
export const isSitePage = (p: string): p is SitePage => (SITE_PAGES as readonly string[]).includes(p);
/** A page of the sales site as its visitors see it: the home is / and /en, the others carry their language. */
export const sitePath = (path: string, lang: string) => (path === "/" ? inLang("/", lang) : `/${lang === "en" ? "en" : "ar"}${path}`);
export const inLang = (path: string, lang: string) => (lang === "en" ? (path === "/" ? "/en" : `/en${path}`) : path);
