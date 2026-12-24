"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { assertFeature } from "@/lib/guard";
import { sendInConversation } from "@/lib/inbox/service";
import type { MediaKind } from "@/lib/messaging/types";

const MAX_BYTES = 16 * 1024 * 1024;

function kindOf(mime: string): MediaKind {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return "document";
}

export async function sendAction(conversationId: string, form: FormData): Promise<{ ok: boolean; error?: string }> {
  let user;
  try {
    user = await assertFeature("inbox", "write");
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "forbidden" };
  }
  const text = String(form.get("text") ?? "").trim();
  const asNote = form.get("note") === "on";
  const file = form.get("file");
  try {
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_BYTES) return { ok: false, error: "file too large" };
      await sendInConversation(actorOf(user), conversationId, {
        kind: kindOf(file.type),
        data: Buffer.from(await file.arrayBuffer()),
        filename: file.name,
        mime: file.type || "application/octet-stream",
        caption: text || undefined,
      });
    } else if (text) {
      await sendInConversation(actorOf(user), conversationId, { kind: asNote ? "note" : "text", text });
    }
    revalidatePath(`/inbox/${conversationId}`);
    return { ok: true };
  } catch (e) {
    revalidatePath(`/inbox/${conversationId}`);
    return { ok: false, error: e instanceof Error ? e.message : "send failed" };
  }
}
