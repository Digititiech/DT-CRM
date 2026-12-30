"use server";
import { loadFile } from "@/lib/files/store";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { assertFeature } from "@/lib/guard";
import { cancelScheduled, claimConversation, forwardMessage, notifyTyping, searchCustomers, sendInConversation, setRead, toggleStar, transferConversation } from "@/lib/inbox/service";
import { createContact } from "@/lib/work/service";
import { redirect } from "next/navigation";
import type { MediaKind } from "@/lib/messaging/types";
import { openedThread } from "@/lib/inbox/reads";

const MAX_BYTES = 16 * 1024 * 1024;
const MAX_FILES = 10;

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
  const replyToId = String(form.get("replyTo") ?? "") || null;
  const when = String(form.get("scheduleAt") ?? "");
  const scheduleAt = when ? new Date(when) : null;
  const mentions = String(form.get("mentions") ?? "").split(",").filter(Boolean);
  // The number picked in the "send from" box; the thread is one whatever the number.
  const fromNumberId = asNote ? null : String(form.get("fromNumber") ?? "") || null;
  const opts = { replyToId, scheduleAt, mentions, fromNumberId };
  try {
    if (scheduleAt) await assertFeature("scheduled", "write");
    if (asNote) await assertFeature("notes", "write");
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "forbidden" };
  }
  const files = [...form.getAll("files"), form.get("file")].filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_FILES) return { ok: false, error: `up to ${MAX_FILES} files at once` };
  if (files.some((f) => f.size > MAX_BYTES)) return { ok: false, error: "a file is larger than 16 MB" };
  try {
    const voice = form.get("voice");
    if (voice instanceof File && voice.size > 0) {
      if (voice.size > MAX_BYTES) return { ok: false, error: "a file is larger than 16 MB" };
      await sendInConversation(actorOf(user), conversationId, {
        kind: "audio", voice: true, seconds: Number(form.get("seconds")) || 1,
        data: Buffer.from(await voice.arrayBuffer()), filename: voice.name, mime: voice.type || "audio/webm",
      }, opts);
    } else if (files.length) {
      // One WhatsApp message per file, in order; the text goes as the first file's caption.
      for (const [i, file] of files.entries()) {
        await sendInConversation(actorOf(user), conversationId, {
          kind: kindOf(file.type),
          data: Buffer.from(await file.arrayBuffer()),
          filename: file.name,
          mime: file.type || "application/octet-stream",
          caption: i === 0 ? text || undefined : undefined,
        }, i === 0 ? opts : { ...opts, replyToId: null, mentions: [] });
      }
    } else if (!asNote && form.get("templateAttachment")) {
      // A template's file goes out with the (edited) text as its caption.
      const a = actorOf(user);
      const [tpl] = await withActor(a, (tx) => tx.select().from(s.messageTemplate).where(eq(s.messageTemplate.id, String(form.get("templateAttachment")))));
      if (!tpl?.attachmentPath) return { ok: false, error: "attachment missing" };
      await sendInConversation(a, conversationId, {
        kind: (tpl.attachmentMime ?? "").startsWith("image/") ? "image" : "document",
        data: await loadFile(tpl.attachmentPath),
        filename: tpl.attachmentName ?? "file",
        mime: tpl.attachmentMime ?? "application/octet-stream",
        caption: text || undefined,
      }, opts);
    } else if (text) {
      await sendInConversation(actorOf(user), conversationId, { kind: asNote ? "note" : "text", text }, opts);
    }
    revalidatePath(`/inbox/${conversationId}`);
    return { ok: true };
  } catch (e) {
    revalidatePath(`/inbox/${conversationId}`);
    return { ok: false, error: e instanceof Error ? e.message : "send failed" };
  }
}

type Result = { ok: true } | { ok: false; error: string };
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : "error" });

async function run(feature: string, fn: (a: ReturnType<typeof actorOf>, name: string) => Promise<unknown>, path?: string): Promise<Result> {
  try {
    const u = await assertFeature(feature, "write");
    await fn(actorOf(u), u.name);
    if (path) revalidatePath(path);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function forwardAction(messageId: string, toConversationId: string) {
  return run("inbox", (a) => forwardMessage(a, messageId, toConversationId), `/inbox/${toConversationId}`);
}
export async function readAction(ids: string[] | "all", read: boolean) {
  return run("inbox", (a) => setRead(a, ids, read), "/inbox");
}
/** The thread is on this person's screen (sent by the page only while it is visible). */
export async function openedAction(conversationId: string): Promise<void> {
  const u = await assertFeature("inbox", "read");
  await openedThread(actorOf(u), conversationId);
}
export async function searchCustomersAction(q: string) {
  const u = await assertFeature("inbox", "read");
  return searchCustomers(actorOf(u), q);
}
/** "Not found → add customer" in the inbox: creates the customer and opens a chat with them. */
export async function addCustomerAction(f: FormData): Promise<Result> {
  let id: string;
  try {
    const u = await assertFeature("contacts", "write");
    id = (await createContact(actorOf(u), { phone: String(f.get("phone") ?? ""), name: String(f.get("name") ?? "") })).id;
  } catch (e) {
    return fail(e);
  }
  redirect(`/inbox/start/${id}`);
}
export async function starAction(conversationId: string) {
  return run("inbox", (a) => toggleStar(a, conversationId), "/inbox");
}
export async function claimAction(conversationId: string) {
  return run("team_inbox", (a) => claimConversation(a, conversationId), `/inbox/${conversationId}`);
}
export async function transferAction(conversationId: string, toUserId: string) {
  return run("inbox", (a) => transferConversation(a, conversationId, toUserId), `/inbox/${conversationId}`);
}
export async function cancelScheduledAction(messageId: string | null, conversationId: string) {
  return run("scheduled", (a) => cancelScheduled(a, messageId ?? { conversationId }), `/inbox/${conversationId}`);
}
export async function typingAction(conversationId: string) {
  return run("inbox", (a, name) => notifyTyping(a, conversationId, name));
}

/* WhatsApp groups */
const gerr = (e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "error" });
async function groupActor() {
  return actorOf(await assertFeature("inbox", "write"));
}
export async function syncGroupsAction(): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  try {
    const { syncGroups } = await import("@/lib/inbox/groups");
    const count = await syncGroups(await groupActor());
    revalidatePath("/inbox", "layout");
    return { ok: true, count };
  } catch (e) {
    return gerr(e);
  }
}
export async function groupDetailsAction(conversationId: string) {
  try {
    const { groupDetails } = await import("@/lib/inbox/groups");
    return { ok: true as const, group: await groupDetails(actorOf(await assertFeature("inbox", "read")), conversationId) };
  } catch (e) {
    return gerr(e);
  }
}
export async function groupMembersAction(conversationId: string, action: "add" | "remove" | "promote" | "demote", phones: string[]): Promise<Result> {
  try {
    const { changeMembers } = await import("@/lib/inbox/groups");
    await changeMembers(await groupActor(), conversationId, action, phones);
    return { ok: true };
  } catch (e) {
    return gerr(e);
  }
}
export async function groupRenameAction(conversationId: string, name: string): Promise<Result> {
  try {
    const { renameGroup } = await import("@/lib/inbox/groups");
    await renameGroup(await groupActor(), conversationId, name);
    revalidatePath(`/inbox/${conversationId}`);
    return { ok: true };
  } catch (e) {
    return gerr(e);
  }
}
export async function groupInviteAction(conversationId: string, reset: boolean) {
  try {
    const { groupInvite } = await import("@/lib/inbox/groups");
    return { ok: true as const, link: await groupInvite(await groupActor(), conversationId, reset) };
  } catch (e) {
    return gerr(e);
  }
}
export async function groupLeaveAction(conversationId: string): Promise<Result> {
  try {
    const { leaveGroup } = await import("@/lib/inbox/groups");
    await leaveGroup(await groupActor(), conversationId);
    return { ok: true };
  } catch (e) {
    return gerr(e);
  }
}

/** Deletes chosen messages of a chat (the word «حذف» is checked again here). */
export async function deleteMessagesAction(conversationId: string, ids: string[], word: string, forEveryone: boolean): Promise<{ ok: true; deleted: number; revoked: number; notRevoked: number } | { ok: false; error: string }> {
  try {
    const { assertConfirmed } = await import("@/lib/delete/service");
    assertConfirmed(word);
    const u = await assertFeature("inbox", "write");
    const { hasExtra } = await import("@/lib/permissions/features");
    if (u.role === "agent" && !hasExtra(u, u.companyFeatures, "inbox", "delete_messages")) throw new Error("forbidden");
    const { deleteMessages } = await import("@/lib/inbox/service");
    const r = await deleteMessages(actorOf(u), conversationId, ids, { forEveryone });
    revalidatePath(`/inbox/${conversationId}`);
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}
