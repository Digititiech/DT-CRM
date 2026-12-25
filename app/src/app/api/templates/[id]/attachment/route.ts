import { eq } from "drizzle-orm";
import { actorOf, getSessionUser } from "@/lib/auth";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { loadFile } from "@/lib/files/store";

/** A template's photo or PDF, for previews (company-scoped by row security). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user?.companyId) return new Response("unauthorized", { status: 401 });
  const { id } = await params;
  const [t] = await withActor(actorOf(user), (tx) => tx.select({ path: s.messageTemplate.attachmentPath, mime: s.messageTemplate.attachmentMime }).from(s.messageTemplate).where(eq(s.messageTemplate.id, id)));
  if (!t?.path) return new Response("not found", { status: 404 });
  const data = await loadFile(t.path);
  return new Response(new Uint8Array(data), { headers: { "Content-Type": t.mime ?? "application/octet-stream", "Cache-Control": "private, max-age=3600" } });
}
