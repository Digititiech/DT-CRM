import { eq } from "drizzle-orm";
import { actorOf, getSessionUser } from "@/lib/auth";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { loadFile } from "@/lib/files/store";

/** A campaign's photo, video or PDF, for the builder's preview (company-scoped by row security). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user?.companyId || user.role === "agent") return new Response("unauthorized", { status: 401 });
  const { id } = await params;
  const [c] = await withActor(actorOf(user), (tx) => tx.select({ path: s.campaign.attachmentPath, mime: s.campaign.attachmentMime }).from(s.campaign).where(eq(s.campaign.id, id)));
  if (!c?.path) return new Response("not found", { status: 404 });
  const data = await loadFile(c.path);
  return new Response(new Uint8Array(data), { headers: { "Content-Type": c.mime ?? "application/octet-stream", "Cache-Control": "private, max-age=3600" } });
}
