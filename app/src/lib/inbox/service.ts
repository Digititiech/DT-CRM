import { agentContactScope } from "@/lib/visibility";
import { and, asc, desc, eq, exists, gt, ilike, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { withActor, withSystem, type Actor, type Db, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { messaging } from "@/lib/messaging";
import type { MediaKind } from "@/lib/messaging/types";
import { saveFile, loadFile } from "@/lib/files/store";

export type InboxFilter = "all" | "mine" | "following" | "unassigned" | "unread" | "starred" | "groups";

const uidOf = (actor: Actor) => (actor.kind === "user" ? actor.userId : "");

/** Conversations the actor can see (RLS), newest first. */
export async function listConversations(actor: Actor, filter: InboxFilter = "all", numberId?: string, limit = 200) {
  return withActor(actor, async (tx) => {
    const uid = uidOf(actor);
    const conds = [];
    if (filter === "mine") conds.push(eq(s.contact.ownerUserId, uid));
    if (filter === "unassigned") conds.push(isNull(s.contact.ownerUserId), eq(s.contact.isGroup, false));
    if (filter === "groups") conds.push(eq(s.contact.isGroup, true));
    if (filter === "unread") conds.push(gt(s.conversation.unreadCount, 0));
    if (filter === "following")
      conds.push(
        exists(tx.select({ one: sql`1` }).from(s.contactFollower).where(and(eq(s.contactFollower.contactId, s.contact.id), eq(s.contactFollower.userId, uid)))),
      );
    if (filter === "starred")
      conds.push(
        exists(tx.select({ one: sql`1` }).from(s.conversationStar).where(and(eq(s.conversationStar.conversationId, s.conversation.id), eq(s.conversationStar.userId, uid)))),
      );
    if (numberId) conds.push(eq(s.conversation.numberId, numberId));
    const scope = agentContactScope(actor, s.conversation.contactId);
    if (scope) conds.push(scope);
    return tx
      .select({
        id: s.conversation.id,
        lastMessageAt: s.conversation.lastMessageAt,
        unread: s.conversation.unreadCount,
        contactId: s.contact.id,
        contactName: s.contact.name,
        contactPhone: s.contact.phone,
        isGroup: s.contact.isGroup,
        ownerUserId: s.contact.ownerUserId,
        numberId: s.whatsappNumber.id,
        numberLabel: s.whatsappNumber.label,
        numberStatus: s.whatsappNumber.status,
        starred: sql<boolean>`exists (select 1 from conversation_star st where st.conversation_id = ${s.conversation.id} and st.user_id = ${uid})`,
        lastBody: sql<string | null>`(select m.body from message m where m.conversation_id = ${s.conversation.id} and m.status <> 'scheduled' order by m.created_at desc limit 1)`,
        lastKind: sql<string | null>`(select m.kind from message m where m.conversation_id = ${s.conversation.id} and m.status <> 'scheduled' order by m.created_at desc limit 1)`,
      })
      .from(s.conversation)
      .innerJoin(s.contact, eq(s.contact.id, s.conversation.contactId))
      .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.conversation.numberId))
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(sql`${s.conversation.lastMessageAt} DESC NULLS LAST`)
      .limit(limit);
  });
}

export async function getThread(actor: Actor, conversationId: string, limit = 300) {
  return withActor(actor, async (tx) => {
    const [conv] = await tx
      .select({
        id: s.conversation.id,
        contactId: s.contact.id,
        contactName: s.contact.name,
        contactPhone: s.contact.phone,
        isGroup: s.contact.isGroup,
        ownerUserId: s.contact.ownerUserId,
        numberId: s.whatsappNumber.id,
        numberLabel: s.whatsappNumber.label,
        numberStatus: s.whatsappNumber.status,
        starred: sql<boolean>`exists (select 1 from conversation_star st where st.conversation_id = ${s.conversation.id} and st.user_id = ${uidOf(actor)})`,
      })
      .from(s.conversation)
      .innerJoin(s.contact, eq(s.contact.id, s.conversation.contactId))
      .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.conversation.numberId))
      .where(eq(s.conversation.id, conversationId));
    if (!conv) return null;
    const messages = (await tx.select().from(s.message).where(eq(s.message.conversationId, conversationId)).orderBy(desc(s.message.createdAt)).limit(limit)).reverse();
    await tx.update(s.conversation).set({ unreadCount: 0 }).where(eq(s.conversation.id, conversationId));
    return { conv, messages };
  });
}

export type Outgoing =
  | { kind: "text"; text: string }
  | { kind: "note"; text: string }
  | { kind: MediaKind; data: Buffer; filename: string; mime: string; caption?: string };

export type SendOpts = {
  /** Our message id being replied to (must be in the same conversation). */
  replyToId?: string | null;
  /** Send later. Must be in the future. */
  scheduleAt?: Date | null;
  /** User ids mentioned in a note; they get a notification. */
  mentions?: string[];
  forwarded?: boolean;
};

async function notifyChange(tx: Tx, conversationId: string, extra: Record<string, unknown> = {}) {
  await tx.execute(sql`select pg_notify('inbox', ${JSON.stringify({ conversationId, ...extra })})`);
}

/** Sends that never reorder the inbox: campaigns and automations. */
const quiet = (origin: string | null) => origin === "campaign" || origin === "automation";

/**
 * Hands one stored outgoing message to WhatsApp and records the result.
 * Used for immediate sends and by the worker for scheduled ones.
 */
async function deliver(actor: Actor, messageId: string) {
  const row = await withActor(actor, async (tx) => {
    const [m] = await tx
      .select({ m: s.message, phone: s.contact.phone, deviceId: s.whatsappNumber.deviceId, channel: s.whatsappNumber.type })
      .from(s.message)
      .innerJoin(s.conversation, eq(s.conversation.id, s.message.conversationId))
      .innerJoin(s.contact, eq(s.contact.id, s.conversation.contactId))
      .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.conversation.numberId))
      .where(eq(s.message.id, messageId));
    if (!m) return null;
    const reply = m.m.replyToId ? (await tx.select({ x: s.message.externalId }).from(s.message).where(eq(s.message.id, m.m.replyToId)))[0]?.x : null;
    return { ...m, replyExternal: reply ?? null };
  });
  if (!row) throw new Error("message not found");
  const { m, phone, deviceId } = row;
  const { isDemoCompany } = await import("@/lib/platform/demo");
  if (await isDemoCompany(actor.companyId)) {
    // Demo account: recorded as sent, never handed to WhatsApp.
    await withActor(actor, async (tx) => {
      await tx.update(s.message).set({ status: "sent", externalId: `demo-out-${messageId}`, createdAt: new Date() }).where(eq(s.message.id, messageId));
      if (!quiet(m.origin)) await tx.update(s.conversation).set({ lastMessageAt: new Date() }).where(eq(s.conversation.id, m.conversationId));
      await notifyChange(tx, m.conversationId);
    });
    return { status: "sent" as const, externalId: `demo-out-${messageId}` };
  }
  const fail = async () => withActor(actor, (tx) => tx.update(s.message).set({ status: "failed" }).where(eq(s.message.id, messageId)));
  if (row.channel === "email") {
    // Email chat (platform CRM): the reply goes out over SMTP, threaded on the customer's last email.
    try {
      const { sendEmailMessage } = await import("@/lib/email/service");
      const r = await sendEmailMessage(actor.companyId, messageId);
      await withActor(actor, async (tx) => {
        await tx.update(s.message).set({ status: "sent", externalId: r.externalId, createdAt: new Date() }).where(eq(s.message.id, messageId));
        if (!quiet(m.origin)) await tx.update(s.conversation).set({ lastMessageAt: new Date() }).where(eq(s.conversation.id, m.conversationId));
        await notifyChange(tx, m.conversationId);
      });
      return { status: "sent" as const, externalId: r.externalId };
    } catch (e) {
      await fail();
      throw e;
    }
  }
  if (!deviceId) {
    await fail();
    throw new Error("number is not linked");
  }
  try {
    let r: { externalId: string | null };
    if (m.kind === "text") r = await messaging().sendText(deviceId, phone, m.body ?? "", { replyToExternalId: row.replyExternal, forwarded: m.forwarded });
    else {
      const path = m.mediaPath?.startsWith("file:") ? m.mediaPath.slice(5) : null;
      if (!path) throw new Error("media missing");
      r = await messaging().sendMedia(deviceId, phone, {
        kind: m.kind as MediaKind,
        data: await loadFile(path),
        filename: path.split("/").pop() ?? "file",
        mime: m.mediaMime ?? "application/octet-stream",
        caption: m.body ?? undefined,
      });
    }
    await withActor(actor, async (tx) => {
      await tx.update(s.message).set({ status: "sent", externalId: r.externalId, createdAt: new Date() }).where(eq(s.message.id, messageId));
      // Bulk and automatic sends do not lift a chat to the top of the inbox: a stream of campaign
      // messages would push customers' new replies down (owner, 2026-12-27). Replies and staff messages do.
      if (!quiet(m.origin)) await tx.update(s.conversation).set({ lastMessageAt: new Date() }).where(eq(s.conversation.id, m.conversationId));
      await notifyChange(tx, m.conversationId);
    });
    return { status: "sent" as const, externalId: r.externalId };
  } catch (e) {
    await fail();
    throw e;
  }
}

/**
 * Send from a conversation the actor can see. Notes stay internal (and notify
 * @mentioned colleagues). A scheduled message is stored and the worker sends it.
 * The row is written before sending so a provider failure shows as "failed".
 */
export async function sendInConversation(actor: Actor, conversationId: string, out: Outgoing, opts: SendOpts = {}) {
  if (actor.kind !== "user") throw new Error("only users send from the inbox");
  if (opts.scheduleAt && opts.scheduleAt.getTime() <= Date.now()) throw new Error("schedule time must be in the future");
  if (opts.scheduleAt && out.kind === "note") throw new Error("notes cannot be scheduled");
  const isMedia = out.kind !== "text" && out.kind !== "note";
  const mediaPath = isMedia ? `file:${await saveFile(out.data, out.mime, out.filename)}` : null;
  const msg = await withActor(actor, async (tx) => {
    const [conv] = await tx.select({ id: s.conversation.id }).from(s.conversation).where(eq(s.conversation.id, conversationId));
    if (!conv) throw new Error("conversation not found");
    if (opts.replyToId) {
      const [q] = await tx.select({ id: s.message.id }).from(s.message).where(and(eq(s.message.id, opts.replyToId), eq(s.message.conversationId, conversationId)));
      if (!q) throw new Error("reply target not found");
    }
    const mentions = out.kind === "note" && opts.mentions?.length
      ? (await tx.select({ id: s.user.id }).from(s.user).where(and(inArray(s.user.id, opts.mentions), eq(s.user.active, true)))).map((u) => u.id)
      : [];
    const [row] = await tx
      .insert(s.message)
      .values({
        conversationId,
        direction: "out",
        kind: out.kind,
        body: out.kind === "text" || out.kind === "note" ? out.text : (out.caption ?? null),
        mediaPath,
        mediaMime: isMedia ? out.mime : null,
        status: out.kind === "note" ? "note" : opts.scheduleAt ? "scheduled" : "sending",
        scheduledAt: opts.scheduleAt ?? null,
        replyToId: opts.replyToId ?? null,
        forwarded: !!opts.forwarded,
        mentions,
        sentByUserId: actor.userId,
      })
      .returning();
    const others = mentions.filter((m) => m !== actor.userId);
    if (others.length)
      await tx.insert(s.notification).values(
        others.map((userId) => ({ userId, kind: "mention", title: "تمت الإشارة إليك في محادثة", body: (out as { text: string }).text.slice(0, 140), link: `/inbox/${conversationId}` })),
      );
    if (out.kind === "note" || opts.scheduleAt) await notifyChange(tx, conversationId);
    return row;
  });
  if (out.kind === "note" || opts.scheduleAt) return msg;
  const r = await deliver(actor, msg.id);
  return { ...msg, ...r };
}

/** Forward a message the actor can see into another conversation they can see. */
export async function forwardMessage(actor: Actor, messageId: string, targetConversationId: string) {
  const src = await withActor(actor, async (tx) => (await tx.select().from(s.message).where(eq(s.message.id, messageId)))[0]);
  if (!src) throw new Error("message not found");
  if (src.kind === "note") throw new Error("internal notes cannot be forwarded");
  if (src.kind === "text") return sendInConversation(actor, targetConversationId, { kind: "text", text: src.body ?? "" }, { forwarded: true });
  const path = src.mediaPath?.startsWith("file:") ? src.mediaPath.slice(5) : null;
  if (!path) throw new Error("media not available yet");
  return sendInConversation(
    actor,
    targetConversationId,
    { kind: src.kind as MediaKind, data: await loadFile(path), filename: path.split("/").pop() ?? "file", mime: src.mediaMime ?? "application/octet-stream", caption: src.body ?? undefined },
    { forwarded: true },
  );
}

/**
 * Cancels waiting messages (one id, or every waiting message of a chat). Anyone who sees the chat
 * cancels its automatic messages and their own; a manager cancels any. Cancelled ones are removed.
 */
export async function cancelScheduled(actor: Actor, messageId: string | { conversationId: string }) {
  return withActor(actor, async (tx) => {
    const manager = actor.kind === "system" || actor.role !== "agent";
    const whose = manager ? sql`true` : or(eq(s.message.sentByUserId, uidOf(actor)), isNull(s.message.sentByUserId));
    const which = typeof messageId === "string" ? eq(s.message.id, messageId) : eq(s.message.conversationId, messageId.conversationId);
    const res = await tx
      .delete(s.message)
      .where(and(which, eq(s.message.status, "scheduled"), whose))
      .returning({ c: s.message.conversationId });
    if (!res.length) throw new Error("scheduled message not found");
    await tx.insert(s.auditLog).values({ actorUserId: uidOf(actor) || null, entity: "conversation", entityId: res[0].c, action: "scheduled.cancelled", data: { count: res.length } });
    await notifyChange(tx, res[0].c);
    return res.length;
  });
}

/** Star / unstar a conversation for the actor only. */
/** Marks chats read (unread count 0) or unread again (at least 1). Visible chats only (row security). */
export async function setRead(actor: Actor, conversationIds: string[] | "all", read: boolean) {
  return withActor(actor, async (tx) => {
    if (read) {
      const where = conversationIds === "all" ? sql`${s.conversation.unreadCount} > 0` : and(inArray(s.conversation.id, conversationIds), sql`${s.conversation.unreadCount} > 0`);
      return (await tx.update(s.conversation).set({ unreadCount: 0 }).where(where).returning({ id: s.conversation.id })).length;
    }
    if (conversationIds === "all" || !conversationIds.length) return 0;
    return (await tx.update(s.conversation).set({ unreadCount: sql`greatest(${s.conversation.unreadCount}, 1)` }).where(inArray(s.conversation.id, conversationIds)).returning({ id: s.conversation.id })).length;
  });
}

/**
 * Search behind the inbox box: every customer the user can see (not only the
 * loaded chats), by name or phone digits, with their newest chat if they have one.
 */
export async function searchCustomers(actor: Actor, q: string, limit = 20) {
  const term = q.trim();
  const digits = term.replace(/\D/g, "");
  if (term.length < 2) return [];
  return withActor(actor, (tx) =>
    tx
      .select({
        id: s.contact.id,
        name: s.contact.name,
        phone: s.contact.phone,
        chatId: sql<string | null>`(SELECT cv.id FROM conversation cv WHERE cv.contact_id = "contact"."id" ORDER BY cv.last_message_at DESC NULLS LAST LIMIT 1)`,
      })
      .from(s.contact)
      .where(or(ilike(s.contact.name, `%${term}%`), digits.length >= 3 ? ilike(s.contact.phone, `%${digits}%`) : undefined))
      .orderBy(sql`${s.contact.lastActivityAt} DESC NULLS LAST`)
      .limit(limit),
  );
}

export async function toggleStar(actor: Actor, conversationId: string) {
  return withActor(actor, async (tx) => {
    const uid = uidOf(actor);
    const del = await tx
      .delete(s.conversationStar)
      .where(and(eq(s.conversationStar.userId, uid), eq(s.conversationStar.conversationId, conversationId)))
      .returning();
    if (del.length) return false;
    await tx.insert(s.conversationStar).values({ userId: uid, conversationId });
    return true;
  });
}

/** Team inbox: take an unowned customer. */
export async function claimConversation(actor: Actor, conversationId: string) {
  return withActor(actor, async (tx) => {
    const [c] = await tx.select({ contactId: s.conversation.contactId }).from(s.conversation).where(eq(s.conversation.id, conversationId));
    if (!c) throw new Error("conversation not found");
    const res = await tx
      .update(s.contact)
      .set({ ownerUserId: uidOf(actor), updatedAt: new Date() })
      .where(and(eq(s.contact.id, c.contactId), isNull(s.contact.ownerUserId)))
      .returning({ id: s.contact.id });
    if (!res.length) throw new Error("already taken");
    await tx.insert(s.auditLog).values({ actorUserId: uidOf(actor), entity: "contact", entityId: c.contactId, action: "claimed" });
    await notifyChange(tx, conversationId);
  });
}

/** Hand a customer (and so the conversation) to a colleague; they are notified. */
export async function transferConversation(actor: Actor, conversationId: string, toUserId: string) {
  // (owner, 2026-12-26) Moving a customer to another employee is a manager's decision.
  if (actor.kind !== "user" || actor.role === "agent") throw new Error("only managers can transfer a customer");
  return withActor(actor, async (tx) => {
    const [c] = await tx.select({ contactId: s.conversation.contactId }).from(s.conversation).where(eq(s.conversation.id, conversationId));
    if (!c) throw new Error("conversation not found");
    const [to] = await tx.select({ id: s.user.id }).from(s.user).where(and(eq(s.user.id, toUserId), eq(s.user.active, true)));
    if (!to) throw new Error("user not found");
    await tx.update(s.contact).set({ ownerUserId: toUserId, updatedAt: new Date() }).where(eq(s.contact.id, c.contactId));
    await tx.insert(s.notification).values({ userId: toUserId, kind: "transfer", title: "حُوّلت إليك محادثة", link: `/inbox/${conversationId}` });
    await tx.insert(s.auditLog).values({ actorUserId: uidOf(actor), entity: "contact", entityId: c.contactId, action: "transferred", data: { to: toUserId } });
    await notifyChange(tx, conversationId);
  });
}

/** "Sara is typing" for colleagues looking at the same conversation (live only, not stored). */
export async function notifyTyping(actor: Actor, conversationId: string, name: string) {
  return withActor(actor, async (tx) => {
    const [c] = await tx.select({ id: s.conversation.id }).from(s.conversation).where(eq(s.conversation.id, conversationId));
    if (c) await notifyChange(tx, conversationId, { typing: { userId: uidOf(actor), name } });
  });
}

/** Worker: send every scheduled message that is due, for one company. */
export async function sendDueScheduled(companyId: string, now = new Date(), db?: Db) {
  const due = await withSystem(
    companyId,
    (tx) => tx.select({ id: s.message.id }).from(s.message).where(and(eq(s.message.status, "scheduled"), lte(s.message.scheduledAt, now))).orderBy(asc(s.message.scheduledAt)).limit(50),
    db,
  );
  let sent = 0;
  for (const m of due) {
    const claimed = await withSystem(
      companyId,
      (tx) => tx.update(s.message).set({ status: "sending" }).where(and(eq(s.message.id, m.id), eq(s.message.status, "scheduled"))).returning({ id: s.message.id }),
      db,
    );
    if (!claimed.length) continue;
    try {
      await deliver({ kind: "system", companyId }, m.id);
      sent++;
    } catch {
      /* marked failed by deliver */
    }
  }
  return sent;
}

/** WhatsApp lets a sender delete for everyone only for a while; we stay well inside it. */
export const REVOKE_WINDOW_MS = 48 * 60 * 60 * 1000;

/**
 * Deletes chosen messages from a chat (part of a conversation). With forEveryone, our own
 * sent messages that are recent enough are also deleted on WhatsApp for the customer; the
 * others are removed from the CRM only. Logged without the message text.
 */
export async function deleteMessages(actor: Actor, conversationId: string, ids: string[], opts: { forEveryone?: boolean; now?: Date } = {}) {
  const pick = [...new Set(ids)].slice(0, 500);
  if (!pick.length) throw new Error("choose at least one message");
  const now = opts.now ?? new Date();
  const rows = await withActor(actor, (tx) =>
    tx
      .select({ id: s.message.id, direction: s.message.direction, externalId: s.message.externalId, createdAt: s.message.createdAt, kind: s.message.kind, phone: s.contact.phone, deviceId: s.whatsappNumber.deviceId, status: s.whatsappNumber.status })
      .from(s.message)
      .innerJoin(s.conversation, eq(s.conversation.id, s.message.conversationId))
      .innerJoin(s.contact, eq(s.contact.id, s.conversation.contactId))
      .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.conversation.numberId))
      .where(and(eq(s.message.conversationId, conversationId), inArray(s.message.id, pick))),
  );
  if (!rows.length) throw new Error("messages not found");
  let revoked = 0;
  let notRevoked = 0;
  if (opts.forEveryone) {
    const { messaging } = await import("@/lib/messaging");
    const p = messaging();
    for (const m of rows) {
      const can = m.direction === "out" && m.kind !== "note" && m.externalId && m.deviceId && m.status === "connected" && now.getTime() - m.createdAt.getTime() < REVOKE_WINDOW_MS && p.revokeMessage;
      if (!can) {
        if (m.direction === "out" && m.kind !== "note") notRevoked++;
        continue;
      }
      try {
        await p.revokeMessage!(m.deviceId!, m.phone, m.externalId!);
        revoked++;
      } catch {
        notRevoked++;
      }
    }
  }
  await withActor(actor, async (tx) => {
    await tx.delete(s.message).where(and(eq(s.message.conversationId, conversationId), inArray(s.message.id, rows.map((r) => r.id))));
    await tx.insert(s.auditLog).values({ actorUserId: uidOf(actor) || null, entity: "conversation", entityId: conversationId, action: "messages.deleted", data: { count: rows.length, forEveryone: !!opts.forEveryone, revoked, notRevoked } });
    await notifyChange(tx, conversationId);
  });
  return { deleted: rows.length, revoked, notRevoked };
}
