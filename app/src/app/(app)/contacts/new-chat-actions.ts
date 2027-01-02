"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { assertFeature } from "@/lib/guard";
import { newChatOptions, startChat } from "@/lib/inbox/start";

const uuid = /^[0-9a-f-]{36}$/;
const KNOWN = ["new_chat_permission", "customer_dnd", "number_down", "no_phone", "not_responsible", "customer not found", "you are not assigned to this number"];

export async function newChatOptionsAction(contactId: string) {
  const u = await assertFeature("inbox", "write");
  if (!uuid.test(contactId)) throw new Error("bad id");
  return newChatOptions(actorOf(u), contactId);
}

export async function startChatAction(contactId: string, numberId: string): Promise<{ ok: true; id: string; created: boolean } | { ok: false; error: string }> {
  try {
    const u = await assertFeature("inbox", "write");
    if (!uuid.test(contactId) || !uuid.test(numberId)) throw new Error("bad id");
    const r = await startChat(actorOf(u), contactId, numberId);
    if (r.created) revalidatePath("/inbox");
    return { ok: true, ...r };
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    return { ok: false, error: KNOWN.includes(m) ? m : "failed" };
  }
}
