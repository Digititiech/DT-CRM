import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { withActor, type Actor, type Tx } from "@/db/client";
import * as s from "@/db/schema";

/**
 * Who has read the customer's messages (owner, 2026-12-30). The unread count belongs to the responsible
 * employee: it goes when THEY open the thread (in the program or on the number's phone), when anyone answers,
 * or when someone presses "mark as read". A manager looking at an employee's chat changes nothing, so the
 * count still tells the manager what the employee has not read.
 */

/** Every channel of the same customer's thread that the actor can see. */
export async function legsOf(tx: Tx, conversationId: string) {
  const [c] = await tx.select({ contactId: s.conversation.contactId }).from(s.conversation).where(eq(s.conversation.id, conversationId));
  if (!c) return null;
  const legs = await tx.select().from(s.conversation).where(eq(s.conversation.contactId, c.contactId)).orderBy(sql`${s.conversation.lastMessageAt} DESC NULLS LAST`);
  return { contactId: c.contactId, legs, ids: legs.map((l) => l.id) };
}

type Reader = { userId: string | null; via: "app" | "phone" };

/** Clears the count of these channels and writes on the unread messages who read them and when. Returns the channels that changed. */
export async function markLegsRead(tx: Tx, legs: { id: string; unreadCount: number }[], by: Reader, at = new Date()) {
  const open = legs.filter((l) => l.unreadCount > 0);
  for (const l of open) {
    await tx.execute(sql`
      UPDATE message SET read_at = ${at.toISOString()}::timestamptz, read_by_user_id = ${by.userId}, read_via = ${by.via}
      WHERE read_at IS NULL AND id IN (SELECT id FROM message WHERE conversation_id = ${l.id} AND direction = 'in' ORDER BY created_at DESC LIMIT ${l.unreadCount})`);
    await tx.update(s.conversation).set({ unreadCount: 0 }).where(eq(s.conversation.id, l.id));
  }
  if (open.length) await tx.execute(sql`select pg_notify('inbox', ${JSON.stringify({ conversationId: open[0].id })})`);
  return open.length;
}

/** The thread is open and visible on this person's screen. */
export async function openedThread(actor: Actor, conversationId: string) {
  if (actor.kind !== "user") return 0;
  return withActor(actor, async (tx) => {
    const t = await legsOf(tx, conversationId);
    if (!t || !t.legs.some((l) => l.unreadCount > 0)) return 0;
    const [c] = await tx.select({ owner: s.contact.ownerUserId, isGroup: s.contact.isGroup }).from(s.contact).where(eq(s.contact.id, t.contactId));
    if (!c.isGroup && c.owner && c.owner !== actor.userId) return 0;
    return markLegsRead(tx, t.legs, { userId: actor.userId, via: "app" });
  });
}

/**
 * Read on the phone itself. Counts only when that phone is the responsible employee's (or the customer has no
 * responsible yet, or the chat is a group): someone else's glance is not the responsible's reading.
 */
export async function readOnPhone(tx: Tx, conversationId: string, upTo: Date, at: Date, answered = false) {
  const [row] = await tx
    .select({ conv: s.conversation, owner: s.contact.ownerUserId, isGroup: s.contact.isGroup, numberOwner: s.whatsappNumber.ownerUserId })
    .from(s.conversation)
    .innerJoin(s.contact, eq(s.contact.id, s.conversation.contactId))
    .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.conversation.numberId))
    .where(eq(s.conversation.id, conversationId));
  if (!row || row.conv.unreadCount < 1) return false;
  if (!answered && !row.isGroup && row.owner && row.owner !== row.numberOwner) {
    const [h] = await tx.select({ u: s.numberHandler.userId }).from(s.numberHandler).where(and(eq(s.numberHandler.numberId, row.conv.numberId), eq(s.numberHandler.userId, row.owner)));
    if (!h) return false;
  }
  // Messages that came after the last one read stay unread.
  const later = await tx.select({ id: s.message.id }).from(s.message).where(and(eq(s.message.conversationId, conversationId), eq(s.message.direction, "in"), sql`${s.message.createdAt} > ${upTo.toISOString()}::timestamptz`)).orderBy(desc(s.message.createdAt)).limit(row.conv.unreadCount);
  await markLegsRead(tx, [row.conv], { userId: null, via: "phone" }, at);
  if (later.length) {
    await tx.update(s.message).set({ readAt: null, readByUserId: null, readVia: null }).where(inArray(s.message.id, later.map((x) => x.id)));
    await tx.update(s.conversation).set({ unreadCount: later.length }).where(eq(s.conversation.id, conversationId));
  }
  return true;
}

/** The "read" and "unread" buttons of the list: the whole thread, by name. */
export async function setRead(actor: Actor, conversationIds: string[] | "all", read: boolean) {
  return withActor(actor, async (tx) => {
    const uid = actor.kind === "user" ? actor.userId : null;
    if (conversationIds !== "all" && !conversationIds.length) return 0;
    if (read) {
      const legs = await tx
        .select()
        .from(s.conversation)
        .where(and(sql`${s.conversation.unreadCount} > 0`, conversationIds === "all" ? undefined : inArray(s.conversation.contactId, tx.select({ c: s.conversation.contactId }).from(s.conversation).where(inArray(s.conversation.id, conversationIds)))));
      await markLegsRead(tx, legs, { userId: uid, via: "app" });
      return legs.length;
    }
    if (conversationIds === "all") return 0;
    const done = await tx.update(s.conversation).set({ unreadCount: sql`greatest(${s.conversation.unreadCount}, 1)` }).where(inArray(s.conversation.id, conversationIds)).returning({ id: s.conversation.id });
    if (done.length) await tx.execute(sql`select pg_notify('inbox', ${JSON.stringify({ conversationId: done[0].id })})`);
    return done.length;
  });
}

/** How many customer messages wait to be read, and in how many threads (groups apart). */
export async function unreadTotals(actor: Actor) {
  return withActor(actor, async (tx) => {
    const [r] = await tx
      .select({ messages: sql<number>`coalesce(sum(${s.conversation.unreadCount}), 0)::int`, chats: sql<number>`count(DISTINCT ${s.conversation.contactId})::int` })
      .from(s.conversation)
      .innerJoin(s.contact, eq(s.contact.id, s.conversation.contactId))
      .where(and(sql`${s.conversation.unreadCount} > 0`, eq(s.contact.isGroup, false)));
    return r;
  });
}
