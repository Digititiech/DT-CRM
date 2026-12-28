/**
 * Pages a search engine may show. Arabic lives at the plain address, English under /en (src/proxy.ts).
 * Every other page is closed by default in the root layout: a new page is private until it is listed here.
 */
export const LANG_HEADER = "x-dt-lang";
export const PUBLIC_ROOTS = ["/login", "/site", "/help", "/developers", "/legal"] as const;
export const isPublicPath = (p: string) => PUBLIC_ROOTS.some((r) => p === r || p.startsWith(`${r}/`));
export const inLang = (path: string, lang: string) => (lang === "en" ? (path === "/" ? "/en" : `/en${path}`) : path);
