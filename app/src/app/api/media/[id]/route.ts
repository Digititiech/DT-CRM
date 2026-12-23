import { eq } from "drizzle-orm";
import { actorOf, getSessionUser } from "@/lib/auth";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { loadFile } from "@/lib/files/store";
import { messaging } from "@/lib/messaging";

/** Serves message media only to users who can see the message (RLS). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return new Response("unauthorized", { status: 401 });
  const { id } = await params;
  const [m] = await withActor(actorOf(user), (tx) =>
    tx.select({ path: s.message.mediaPath, mime: s.message.mediaMime }).from(s.message).where(eq(s.message.id, id)),
  );
  if (!m?.path) return new Response("not found", { status: 404 });
  try {
    if (m.path.startsWith("file:")) {
      const data = await loadFile(m.path.slice(5));
      return new Response(new Uint8Array(data), { headers: { "Content-Type": m.mime ?? "application/octet-stream", "Cache-Control": "private, max-age=86400" } });
    }
    if (m.path.startsWith("provider:")) {
      const { data, mime } = await messaging().fetchMedia(m.path.slice(9));
      return new Response(new Uint8Array(data), { headers: { "Content-Type": mime, "Cache-Control": "private, max-age=3600" } });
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
