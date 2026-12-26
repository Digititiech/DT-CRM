import { loadFile } from "@/lib/files/store";

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

/** Streams a stored picture (logo or stamp) as an image, or 404. */
export async function serveImage(path: string | null | undefined, cache = "private, max-age=300") {
  if (!path) return new Response("not found", { status: 404 });
  const body = await loadFile(path).catch(() => null);
  if (!body) return new Response("not found", { status: 404 });
  return new Response(new Uint8Array(body), { headers: { "Content-Type": MIME[path.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream", "Cache-Control": cache } });
}
