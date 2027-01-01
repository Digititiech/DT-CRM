import { NextResponse, type NextRequest } from "next/server";
import { publicBase } from "@/lib/public-url";
import { isPublicPath, isSitePage, LANG_HEADER } from "@/lib/seo-paths";

/**
 * /en/help is /help in English: an address of its own, so search engines can index both languages.
 * The sales site's pages carry both languages in their address: /ar/pricing and /en/pricing. /ar is its Arabic home.
 */
export function proxy(req: NextRequest) {
  const url = req.nextUrl.clone();
  const [, lang, rest] = /^\/(ar|en)(\/.*)?$/.exec(url.pathname) ?? [];
  url.pathname = rest || "/";
  const open = (path: string) => {
    url.pathname = path;
    const headers = new Headers(req.headers);
    headers.set(LANG_HEADER, lang);
    return NextResponse.rewrite(url, { request: { headers } });
  };
  if (isSitePage(url.pathname)) return open(`/site${url.pathname}`);
  // Arabic has no prefix anywhere else, so any other /ar/… address does not exist.
  if (lang === "ar") return url.pathname === "/" ? open("/site") : NextResponse.next();
  if (!isPublicPath(url.pathname)) return NextResponse.redirect(new URL(url.pathname + url.search, publicBase(req)));
  return open(url.pathname);
}

export const config = { matcher: ["/en", "/en/:path*", "/ar", "/ar/:path*"] };
