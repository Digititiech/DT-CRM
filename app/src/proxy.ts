import { NextResponse, type NextRequest } from "next/server";
import { publicBase } from "@/lib/public-url";
import { isPublicPath, LANG_HEADER } from "@/lib/seo-paths";

/** /en/help is /help in English: an address of its own, so search engines can index both languages. */
export function proxy(req: NextRequest) {
  const url = req.nextUrl.clone();
  url.pathname = url.pathname.replace(/^\/en(?=\/|$)/, "") || "/";
  if (!isPublicPath(url.pathname)) return NextResponse.redirect(new URL(url.pathname + url.search, publicBase(req)));
  const headers = new Headers(req.headers);
  headers.set(LANG_HEADER, "en");
  return NextResponse.rewrite(url, { request: { headers } });
}

export const config = { matcher: ["/en", "/en/:path*"] };
