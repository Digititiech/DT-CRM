import { eq } from "drizzle-orm";
import { actorOf, getSessionUser } from "@/lib/auth";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { loadFile } from "@/lib/files/store";
import { messaging } from "@/lib/messaging";
import { resolveType } from "@/lib/files/sniff";

/**
 * Headers for a media file: its real type (from the bytes when the store gave none) and a file
 * name with the right extension, so a saved video plays as .mp4, a voice note as .ogg, etc.
 */
function headers(data: Buffer, mime: string | null | undefined, id: string, at: Date, download: boolean, cache: string) {
  const t = resolveType(data, mime);
  const day = at.toISOString().slice(0, 10);
  const kind = t.mime.split("/")[0];
  const name = `${kind === "application" ? "file" : kind}-${day}-${id.slice(0, 8)}.${t.ext}`;
  return { "Content-Type": t.mime, "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"`, "Cache-Control": cache, "X-Content-Type-Options": "nosniff" };
}

/** The file, or the part of it the player asked for: Safari plays sound and video only from a server that answers ranges. */
function serve(req: Request, data: Buffer, h: Record<string, string>) {
  const all = { ...h, "Accept-Ranges": "bytes" };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (!m || (!m[1] && !m[2])) return new Response(new Uint8Array(data), { headers: { ...all, "Content-Length": String(data.length) } });
  const start = m[1] ? Number(m[1]) : Math.max(0, data.length - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), data.length - 1) : data.length - 1;
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${data.length}` } });
  return new Response(new Uint8Array(data.subarray(start, end + 1)), { status: 206, headers: { ...all, "Content-Range": `bytes ${start}-${end}/${data.length}`, "Content-Length": String(end - start + 1) } });
}

/** Serves message media only to users who can see the message (RLS). ?download=1 saves it. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return new Response("unauthorized", { status: 401 });
  const { id } = await params;
  const [m] = await withActor(actorOf(user), (tx) =>
    tx.select({ path: s.message.mediaPath, mime: s.message.mediaMime, at: s.message.createdAt }).from(s.message).where(eq(s.message.id, id)),
  );
  if (!m?.path) return new Response("not found", { status: 404 });
  const download = new URL(req.url).searchParams.get("download") === "1";
  try {
    if (m.path.startsWith("file:")) {
      const data = await loadFile(m.path.slice(5));
      return serve(req, data, headers(data, m.mime, id, m.at, download, "private, max-age=86400"));
    }
    if (m.path.startsWith("provider:")) {
      const { data, mime } = await messaging().fetchMedia(m.path.slice(9));
      return serve(req, data, headers(data, m.mime ?? mime, id, m.at, download, "private, max-age=3600"));
    }
    if (m.path.startsWith("url:https://")) {
      // Imported history (GoHighLevel): the file still lives on their CDN.
      return Response.redirect(m.path.slice(4), 302);
    }
  } catch {
    return new Response("unavailable", { status: 502 });
  }
  return new Response("not found", { status: 404 });
}
