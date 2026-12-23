import { and, desc, eq, exists, isNull, sql } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";
import { messaging } from "@/lib/messaging";
import type { MediaKind } from "@/lib/messaging/types";
import { saveFile } from "@/lib/files/store";

export type InboxFilter = "all" | "mine" | "following" | "unassigned";

/** Conversations the actor can see (RLS), newest first. */
export async function listConversations(actor: Actor, filter: InboxFilter = "all", numberId?: string, limit = 100) {
  return withActor(actor, async (tx) => {
    const uid = actor.kind === "user" ? actor.userId : "";
    const conds = [];
    if (filter === "mine") conds.push(eq(s.contact.ownerUserId, uid));
    if (filter === "unassigned") conds.push(isNull(s.contact.ownerUserId));
    if (filter === "following")
      conds.push(
        exists(
          tx
            .select({ one: sql`1` })
            .from(s.contactFollower)
            .where(and(eq(s.contactFollower.contactId, s.contact.id), eq(s.contactFollower.userId, uid))),
        ),
      );
    if (numberId) conds.push(eq(s.conversation.numberId, numberId));
    return tx
      .select({
        id: s.conversation.id,
        lastMessageAt: s.conversation.lastMessageAt,
        unread: s.conversation.unreadCount,
        contactId: s.contact.id,
        contactName: s.contact.name,
        contactPhone: s.contact.phone,
        ownerUserId: s.contact.ownerUserId,
        numberLabel: s.whatsappNumber.label,
        lastBody: sql<string | null>`(select m.body from message m where m.conversation_id = ${s.conversation.id} order by m.created_at desc limit 1)`,
        lastKind: sql<string | null>`(select m.kind from message m where m.conversation_id = ${s.conversation.id} order by m.created_at desc limit 1)`,
      })
      .from(s.conversation)
      .innerJoin(s.contact, eq(s.contact.id, s.conversation.contactId))
      .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.conversation.numberId))
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(s.conversation.lastMessageAt))
      .limit(limit);
  });
}

export async function getThread(actor: Actor, conversationId: string, limit = 200) {
  return withActor(actor, async (tx) => {
    const [conv] = await tx
      .select({
        id: s.conversation.id,
        contactId: s.contact.id,
        contactName: s.contact.name,
        contactPhone: s.contact.phone,
        ownerUserId: s.contact.ownerUserId,
        numberId: s.whatsappNumber.id,
        numberLabel: s.whatsappNumber.label,
        numberStatus: s.whatsappNumber.status,
      })
      .from(s.conversation)
      .innerJoin(s.contact, eq(s.contact.id, s.conversation.contactId))
      .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.conversation.numberId))
      .where(eq(s.conversation.id, conversationId));
    if (!conv) return null;
    const messages = (
      await tx
        .select()
        .from(s.message)
        .where(eq(s.message.conversationId, conversationId))
        .orderBy(desc(s.message.createdAt))
        .limit(limit)
    ).reverse();
    await tx.update(s.conversation).set({ unreadCount: 0 }).where(eq(s.conversation.id, conversationId));
    return { conv, messages };
  });
}

export type Outgoing =
  | { kind: "text"; text: string }
  | { kind: "note"; text: string }
  | { kind: MediaKind; data: Buffer; filename: string; mime: string; caption?: string };

/**
 * Send from a conversation the actor can see. Notes stay internal. The message
 * row is written before sending so a provider failure is visible as "failed".
 */
export async function sendInConversation(actor: Actor, conversationId: string, out: Outgoing) {
  if (actor.kind !== "user") throw new Error("only users send from the inbox");
  const target = await withActor(actor, async (tx) => {
    const [row] = await tx
      .select({ phone: s.contact.phone, deviceId: s.whatsappNumber.deviceId })
      .from(s.conversation)
      .innerJoin(s.contact, eq(s.contact.id, s.conversation.contactId))
      .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.conversation.numberId))
      .where(eq(s.conversation.id, conversationId));
    return row ?? null;
  });
  if (!target) throw new Error("conversation not found");

  const mediaPath = out.kind !== "text" && out.kind !== "note" ? `file:${await saveFile(out.data, out.mime, out.filename)}` : null;
  const [msg] = await withActor(actor, (tx) =>
    tx
      .insert(s.message)
      .values({
        conversationId,
        direction: "out",
        kind: out.kind,
        body: out.kind === "text" || out.kind === "note" ? out.text : (out.caption ?? null),
        mediaPath,
        mediaMime: out.kind !== "text" && out.kind !== "note" ? out.mime : null,
        status: out.kind === "note" ? "note" : "sending",
        sentByUserId: actor.userId,
      })
      .returning(),
  );
  if (out.kind === "note") return msg;

  if (!target.deviceId) {
    await withActor(actor, (tx) => tx.update(s.message).set({ status: "failed" }).where(eq(s.message.id, msg.id)));
    throw new Error("number is not linked");
  }
  try {
    const r =
      out.kind === "text"
        ? await messaging().sendText(target.deviceId, target.phone, out.text)
        : await messaging().sendMedia(target.deviceId, target.phone, out);
    await withActor(actor, async (tx) => {
      await tx.update(s.message).set({ status: "sent", externalId: r.externalId }).where(eq(s.message.id, msg.id));
      await tx.update(s.conversation).set({ lastMessageAt: new Date() }).where(eq(s.conversation.id, conversationId));
      await tx.execute(sql`select pg_notify('inbox', ${JSON.stringify({ conversationId })})`);
    });
    return { ...msg, status: "sent", externalId: r.externalId };
  } catch (e) {
    await withActor(actor, (tx) => tx.update(s.message).set({ status: "failed" }).where(eq(s.message.id, msg.id)));
    throw e;
  }
}
