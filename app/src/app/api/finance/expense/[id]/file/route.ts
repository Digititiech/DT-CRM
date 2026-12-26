import { eq } from "drizzle-orm";
import { actorOf, getSessionUser } from "@/lib/auth";
import { hasExtra } from "@/lib/permissions/features";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { loadFile } from "@/lib/files/store";

/** An expense's receipt, for staff who may see expenses. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await getSessionUser();
  if (!u?.companyId) return new Response("unauthorized", { status: 401 });
  if (!hasExtra(u, u.companyFeatures, "finance", "expenses")) return new Response("forbidden", { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("not found", { status: 404 });
  const [e] = await withActor(actorOf(u), (tx) => tx.select().from(s.finExpense).where(eq(s.finExpense.id, id)));
  if (!e?.attachmentPath) return new Response("not found", { status: 404 });
  const body = await loadFile(e.attachmentPath);
  return new Response(new Uint8Array(body), { headers: { "Content-Type": e.attachmentMime ?? "application/octet-stream", "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(e.attachmentName ?? "receipt")}`, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
}
