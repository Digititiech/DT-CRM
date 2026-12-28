import { png, shareImage, siteImage } from "@/lib/brand/images";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ lang: string }> }) {
  const lang = (await params).lang.replace(/\.png$/, "");
  if (lang === "site-ar" || lang === "site-en") return png(await siteImage(lang === "site-ar" ? "ar" : "en"));
  return lang === "ar" || lang === "en" ? png(await shareImage(lang)) : new Response("not found", { status: 404 });
}
