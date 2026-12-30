import { actorOf } from "@/lib/auth";
import { kindOf, MAX_FILE } from "@/lib/files/kind";
import { assertFeature } from "@/lib/guard";
import { hasExtra } from "@/lib/permissions/features";
import { sendInConversation } from "@/lib/inbox/service";

const no = (status: number, error: string) => Response.json({ ok: false, error }, { status });

/**
 * One written message, file or voice note from the chat's outbox (lib/client/outbox.ts), apart from server actions: those run one at a
 * time in a tab, so a long upload would hold every other message. The browser names the message (id), so sending again
 * after a lost answer never sends it twice.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  let user;
  try {
    user = await assertFeature("inbox", "write");
  } catch (e) {
    const m = e instanceof Error ? e.message : "forbidden";
    return no(m === "unauthorized" ? 401 : 403, m);
  }
  if (Number(req.headers.get("content-length") ?? 0) > MAX_FILE + 64 * 1024) return no(413, "a file is larger than 16 MB");
  const { id: conversationId } = await params;
  let f: FormData;
  try {
    f = await req.formData();
  } catch {
    return no(400, "upload incomplete");
  }
  const str = (k: string) => String(f.get(k) ?? "").trim();
  const id = str("id"), file = f.get("file"), when = str("scheduleAt");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id) || !/^[0-9a-f-]{36}$/.test(conversationId)) return no(400, "bad id");
  const opts = { id, replyToId: str("replyTo") || null, fromNumberId: str("fromNumber") || null, scheduleAt: when ? new Date(when) : null };
  const voice = str("voice") === "1", text = str("text");
  if (file instanceof File && file.size) {
    if (user.role === "agent" && !hasExtra(user, user.companyFeatures, "inbox", "attachments")) return no(403, "forbidden");
    if (file.size > MAX_FILE) return no(413, "a file is larger than 16 MB");
  } else if (file || !text) return no(400, "attachment missing");
  try {
    if (when) await assertFeature("scheduled", "write");
    await sendInConversation(actorOf(user), conversationId, !(file instanceof File) ? { kind: "text", text } : {
      kind: voice ? "audio" : kindOf(file.type),
      data: Buffer.from(await file.arrayBuffer()),
      filename: file.name,
      mime: file.type || (voice ? "audio/webm" : "application/octet-stream"),
      ...(voice ? { voice: true, seconds: Number(str("seconds")) || 1 } : { caption: str("caption") || undefined }),
    }, opts);
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "send failed" });
  }
}
