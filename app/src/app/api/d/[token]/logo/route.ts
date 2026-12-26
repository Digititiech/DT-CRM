import { docByToken } from "@/lib/finance/service";
import { loadFile } from "@/lib/files/store";

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

/** The seller logo frozen on a document, for its public page and print. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const r = await docByToken((await params).token, undefined, false).catch(() => null);
  const logo = (r?.doc.seller as Record<string, string> | undefined)?.logo;
  if (!logo) return new Response("not found", { status: 404 });
  const body = await loadFile(logo).catch(() => null);
  if (!body) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(body), { headers: { "Content-Type": MIME[logo.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream", "Cache-Control": "public, max-age=86400" } });
}
