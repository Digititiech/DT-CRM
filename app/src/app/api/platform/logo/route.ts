import { getPlatformConfig } from "@/lib/platform/config";
import { loadFile } from "@/lib/files/store";

export const dynamic = "force-dynamic";
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

/** The platform's logo (public: shown on the sign-in, legal and public form pages). */
export async function GET() {
  const logo = (await getPlatformConfig()).brand.logo;
  if (!logo) return new Response("not found", { status: 404 });
  const body = await loadFile(logo).catch(() => null);
  if (!body) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(body), {
    headers: { "Content-Type": MIME[logo.split(".").pop() ?? ""] ?? "application/octet-stream", "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" },
  });
}
