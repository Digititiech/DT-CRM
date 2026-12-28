import { png, shareImage } from "@/lib/brand/images";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ lang: string }> }) {
  const lang = (await params).lang.replace(/\.png$/, "");
  return lang === "ar" || lang === "en" ? png(await shareImage(lang)) : new Response("not found", { status: 404 });
}
