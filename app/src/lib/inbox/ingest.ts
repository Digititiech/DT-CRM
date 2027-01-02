import { and, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import * as s from "@/db/schema";
import { claimPhone } from "@/lib/admin/numbers";
import type { InboundEvent } from "@/lib/messaging/types";
import { emit } from "@/lib/automation/emit";
import { alertNewCustomer } from "@/lib/settings/company";
import { contactByPhone } from "@/lib/contacts/lookup";
import { readOnPhone } from "./reads";
import { applyOptOut } from "@/lib/campaigns/service";

export { DEFAULT_ASSIGNEE_KEY } from "@/lib/settings/keys";
import { DEFAULT_ASSIGNEE_KEY, ROUTING_BY_NUMBER_KEY, ROUTING_FOLLOW_KEY } from "@/lib/settings/keys";

export type IngestResult =
  | { kind: "message"; conversationId: string; contactId: string; messageId: string | null; isNewContact: boolean; duplicate: boolean }
  | { kind: "ack"; updated: number }
  | { kind: "logged_out"; numberId: string | null }
  | { kind: "ignored"; reason: string };

async function findNumber(tx: Tx, deviceId: string | null, devicePhone: string | null) {
  if (deviceId) {
    const [n] = await tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.deviceId, deviceId));
    if (n) return n;
  }
  if (devicePhone) {
    const [n] = await tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.phone, devicePhone));
    if (n) return n;
  }
  return null;
}

async function getSetting<T>(tx: Tx, key: string): Promise<T | null> {
  const [row] = await tx.select().from(s.setting).where(eq(s.setting.key, key));
  return row ? (row.value as T) : null;
}

async function notify(tx: Tx, userIds: string[], n: { kind: string; title: string; body?: string; link?: string }) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return;
  await tx.insert(s.notification).values(ids.map((userId) => ({ userId, ...n })));
}

/**
 * Applies one inbound WhatsApp event. Must run as the system actor.
 * Routing (spec §3):
 *  1. new customer on a sales number -> owner = the number's owner
 *  2. new customer on another number -> owner = default assignee (setting)
 *  3. existing customer with an owner writes to a number that is not the
 *     owner's -> that number's people become followers; the owner is notified
 */
/**
 * Stores one inbound event. With `history`, the message is an old one pulled
 * from the phone: no unread count, no alerts, no automations, no live push.
 */
export async function ingestEvent(tx: Tx, ev: InboundEvent, opts: { history?: boolean; numberId?: string } = {}): Promise<IngestResult> {
  const history = !!opts.history;
  if (ev.type === "ignored") return { kind: "ignored", reason: ev.reason };

  if (ev.type === "ack") {
    const at = ev.at ?? new Date();
    // Receipts arrive out of order: a late "delivered" never takes "read" back, and the first time counts.
    const rows = await tx
      .update(s.message)
      .set({
        status: ev.status === "read" ? "read" : sql`CASE WHEN ${s.message.status} = 'read' THEN 'read' ELSE 'delivered' END`,
        deliveredAt: sql`coalesce(${s.message.deliveredAt}, ${at.toISOString()}::timestamptz)`,
        ...(ev.status === "read" ? { readAt: sql`coalesce(${s.message.readAt}, ${at.toISOString()}::timestamptz)` } : {}),
      })
      .where(and(inArray(s.message.externalId, ev.externalIds), eq(s.message.direction, "out")))
      .returning({ id: s.message.id, c: s.message.conversationId });
    // A receipt for the customer's own message: the number's phone read it.
    if (ev.status === "read") {
      const theirs = await tx
        .select({ c: s.message.conversationId, last: sql<string>`max(${s.message.createdAt})` })
        .from(s.message)
        .where(and(inArray(s.message.externalId, ev.externalIds), eq(s.message.direction, "in")))
        .groupBy(s.message.conversationId);
      for (const t of theirs) if (await readOnPhone(tx, t.c, new Date(t.last), at)) rows.push({ id: "", c: t.c });
    }
    for (const c of new Set(rows.filter((r) => r.id).map((r) => r.c))) await tx.execute(sql`select pg_notify('inbox', ${JSON.stringify({ conversationId: c })})`);
    return { kind: "ack", updated: rows.length };
  }

  const number = opts.numberId
    ? (await tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.id, opts.numberId)))[0]
    : await findNumber(tx, ev.deviceId, ev.devicePhone);

  if (ev.type === "logged_out") {
    if (number) {
      await tx
        .update(s.whatsappNumber)
        .set({ status: "logged_out", lastStatusAt: new Date() })
        .where(eq(s.whatsappNumber.id, number.id));
      const admins = await tx.select({ id: s.user.id }).from(s.user).where(and(eq(s.user.role, "admin"), eq(s.user.active, true)));
      await notify(tx, admins.map((a) => a.id), {
        kind: "number_disconnected",
        title: `انفصل رقم الواتساب ${number.label}`,
        body: ev.reason,
        link: "/settings/numbers",
      });
    }
    return { kind: "logged_out", numberId: number?.id ?? null };
  }

  if (!number) return { kind: "ignored", reason: "unknown number" };
  // A link not confirmed yet: nothing is stored until we know its phone is free (settleLink decides; the catch-up brings what waited).
  const settled = number.status === "connected" || !!opts.numberId;
  if (!settled && number.status === "connecting" && !ev.devicePhone) return { kind: "ignored", reason: "link not confirmed yet" };
  if (ev.devicePhone && ev.deviceId && number.deviceId === ev.deviceId && (!number.phone || !settled)) {
    const got = await claimPhone(tx, number.id, ev.devicePhone);
    if (got === "ok") number.phone = ev.devicePhone;
    else if (!settled) return { kind: "ignored", reason: "phone linked elsewhere" };
  }

  // A live message proves the number is being read (written at most twice a minute).
  if (!history) await tx.update(s.whatsappNumber).set({ lastSyncAt: new Date() }).where(and(eq(s.whatsappNumber.id, number.id), sql`(${s.whatsappNumber.lastSyncAt} IS NULL OR ${s.whatsappNumber.lastSyncAt} < now() - interval '30 seconds')`));
  if (ev.group) return ingestGroupMessage(tx, ev, number, history);

  // Resolve the customer's phone: learn LID ↔ phone pairs, and look up a LID we learned before.
  if (ev.contactPhone && ev.contactLid) {
    await tx
      .insert(s.whatsappLid)
      .values({ lid: ev.contactLid, phone: ev.contactPhone })
      .onConflictDoUpdate({ target: [s.whatsappLid.companyId, s.whatsappLid.lid], set: { phone: ev.contactPhone, updatedAt: new Date() } });
  }
  if (!ev.contactPhone && ev.contactLid) {
    const [m] = await tx.select({ phone: s.whatsappLid.phone }).from(s.whatsappLid).where(eq(s.whatsappLid.lid, ev.contactLid));
    if (m) ev = { ...ev, contactPhone: m.phone };
  }
  if (!ev.contactPhone) return { kind: "ignored", reason: "private id without a known phone" };
  if (ev.contactPhone === number.phone) return { kind: "ignored", reason: "message to self" };
  const contactPhone = ev.contactPhone;

  const handlers = (
    await tx.select({ userId: s.numberHandler.userId }).from(s.numberHandler).where(eq(s.numberHandler.numberId, number.id))
  ).map((h) => h.userId);
  const numberPeople = [...new Set([...(number.ownerUserId ? [number.ownerUserId] : []), ...handlers])];

  // Contact: find or create, applying routing rules 1 and 2.
  // A second phone of a customer we know (merged earlier) belongs to the same thread.
  const known = await contactByPhone(tx, contactPhone);
  const peerPhone = known?.peer ?? "";
  let contact = known?.contact;
  let isNewContact = false;
  if (!contact) {
    isNewContact = true;
    const byNumber = (await getSetting<boolean>(tx, ROUTING_BY_NUMBER_KEY)) !== false;
    const owner =
      byNumber && number.type === "sales" && number.ownerUserId
        ? number.ownerUserId
        : ((await getSetting<string>(tx, DEFAULT_ASSIGNEE_KEY)) || null);
    [contact] = await tx
      .insert(s.contact)
      .values({
        phone: contactPhone,
        name: ev.fromMe ? null : ev.contactName,
        source: "whatsapp",
        ownerUserId: owner,
      })
      .onConflictDoNothing({ target: [s.contact.companyId, s.contact.phone] })
      .returning();
    if (!contact) {
      [contact] = await tx.select().from(s.contact).where(eq(s.contact.phone, contactPhone));
      isNewContact = false;
    } else if (owner && history) {
      await tx.insert(s.auditLog).values({ entity: "contact", entityId: contact.id, action: "owner_assigned", data: { owner, reason: "history_sync", numberId: number.id } });
    } else if (owner) {
      await tx.insert(s.auditLog).values({
        entity: "contact",
        entityId: contact.id,
        action: "owner_assigned",
        data: { owner, reason: byNumber && number.type === "sales" && number.ownerUserId ? "sales_number" : "default_assignee", numberId: number.id },
      });
      await notify(tx, [owner], {
        kind: "contact_assigned",
        title: "عميل جديد مسند لك",
        body: ev.contactName ?? `+${contactPhone}`,
        link: `/contacts/${contact.id}`,
      });
    }
  } else if (!contact.name && ev.contactName && !ev.fromMe) {
    await tx.update(s.contact).set({ name: ev.contactName, updatedAt: new Date() }).where(eq(s.contact.id, contact.id));
  }

  // Rule 3: an owned customer writes to someone else's number.
  if (!history && !isNewContact && !ev.fromMe && contact.ownerUserId && !numberPeople.includes(contact.ownerUserId) && (await getSetting<boolean>(tx, ROUTING_FOLLOW_KEY)) !== false) {
    const newFollowers = numberPeople.filter((u) => u !== contact.ownerUserId);
    if (newFollowers.length) {
      const added = await tx
        .insert(s.contactFollower)
        .values(newFollowers.map((userId) => ({ contactId: contact.id, userId })))
        .onConflictDoNothing()
        .returning();
      if (added.length) {
        await tx.insert(s.auditLog).values({
          entity: "contact",
          entityId: contact.id,
          action: "followers_added",
          data: { users: added.map((a) => a.userId), numberId: number.id },
        });
      }
    }
    await notify(tx, [contact.ownerUserId], {
      kind: "customer_on_other_number",
      title: `عميلك يتواصل على رقم ${number.label}`,
      body: contact.name ?? `+${contact.phone}`,
      link: `/contacts/${contact.id}`,
    });
  }

  // The channel of the customer's one thread: their address × our number.
  const [conv] = await tx
    .insert(s.conversation)
    .values({ contactId: contact.id, numberId: number.id, peerPhone, lastMessageAt: ev.at })
    .onConflictDoUpdate({
      target: [s.conversation.contactId, s.conversation.numberId, s.conversation.peerPhone],
      set: { lastMessageAt: sql`greatest(${s.conversation.lastMessageAt}, excluded.last_message_at)` },
    })
    .returning();

  const inserted = await tx
    .insert(s.message)
    .values({
      conversationId: conv.id,
      externalId: ev.externalId,
      direction: ev.fromMe ? "out" : "in",
      kind: ev.media?.kind ?? "text",
      body: ev.body,
      mediaPath: ev.media ? `provider:${ev.media.ref}` : null,
      status: ev.fromMe ? "sent" : "received",
      origin: ev.fromMe ? "phone" : null,
      createdAt: ev.at,
    })
    .onConflictDoNothing({ target: [s.message.companyId, s.message.externalId] })
    .returning({ id: s.message.id });

  const duplicate = inserted.length === 0;
  if (!duplicate && !ev.fromMe && !history) {
    await tx
      .update(s.conversation)
      .set({ unreadCount: sql`${s.conversation.unreadCount} + 1` })
      .where(eq(s.conversation.id, conv.id));
  }
  // Answered from the phone itself: what came before the answer was read there.
  if (!duplicate && ev.fromMe && !history) await readOnPhone(tx, conv.id, ev.at, ev.at, true);
  if (!duplicate && !history) {
    await tx.execute(sql`select pg_notify('inbox', ${JSON.stringify({ conversationId: conv.id, contactId: contact.id })})`);
  }
  if (!duplicate && !ev.fromMe && !history) {
    await applyOptOut(tx, contact.id, ev.body);
    if (isNewContact) {
      await emit(tx, "contact.created", { contactId: contact.id, source: "whatsapp", numberId: number.id });
      await alertNewCustomer(tx, contact, `واتساب ${number.label}`);
    }
    await emit(tx, "message.received", { contactId: contact.id, conversationId: conv.id, messageId: inserted[0].id, numberId: number.id, text: ev.body ?? "", firstMessage: isNewContact });
  }

  return { kind: "message", conversationId: conv.id, contactId: contact.id, messageId: inserted[0]?.id ?? null, isNewContact, duplicate };
}

type MessageEvent = Extract<InboundEvent, { type: "message" }>;
type NumberRow = typeof s.whatsappNumber.$inferSelect;

/** Best-effort group name from WhatsApp (a few seconds at most). */
export async function fetchGroupName(number: Pick<NumberRow, "deviceId">, jid: string): Promise<string | null> {
  if (!number.deviceId) return null;
  try {
    const { messaging } = await import("@/lib/messaging");
    const p = messaging();
    if (!p.groupInfo) return null;
    const info = await Promise.race([p.groupInfo(number.deviceId, jid), new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
    return info?.name || null;
  } catch {
    return null;
  }
}

/** The group's record (a contact with is_group), made on first sight. */
export async function groupContact(tx: Tx, number: NumberRow, jid: string, name?: string | null) {
  const [have] = await tx.select().from(s.contact).where(eq(s.contact.phone, jid));
  if (have) {
    if (!have.isGroup) await tx.update(s.contact).set({ isGroup: true }).where(eq(s.contact.id, have.id));
    if (name && name !== have.name) await tx.update(s.contact).set({ name, updatedAt: new Date() }).where(eq(s.contact.id, have.id));
    return { ...have, isGroup: true, name: name || have.name };
  }
  const title = name ?? (await fetchGroupName(number, jid));
  const [made] = await tx
    .insert(s.contact)
    .values({ phone: jid, name: title, isGroup: true, source: "whatsapp_group", ownerUserId: null, dnd: true })
    .onConflictDoNothing({ target: [s.contact.companyId, s.contact.phone] })
    .returning();
  return made ?? (await tx.select().from(s.contact).where(eq(s.contact.phone, jid)))[0];
}

/**
 * A message in a WhatsApp group: stored on the group's chat with who wrote it.
 * Groups have no owner (the number's team sees them), never get routing, automations,
 * opt-out handling or campaign sends (dnd is set so bulk sends skip them).
 */
async function ingestGroupMessage(tx: Tx, ev: MessageEvent, number: NumberRow, history: boolean): Promise<IngestResult> {
  const jid = ev.group!.jid;
  const contact = await groupContact(tx, number, jid);
  const [conv] = await tx
    .insert(s.conversation)
    .values({ contactId: contact.id, numberId: number.id, lastMessageAt: ev.at })
    .onConflictDoUpdate({
      target: [s.conversation.contactId, s.conversation.numberId, s.conversation.peerPhone],
      set: { lastMessageAt: sql`greatest(${s.conversation.lastMessageAt}, excluded.last_message_at)` },
    })
    .returning();
  const inserted = await tx
    .insert(s.message)
    .values({
      conversationId: conv.id,
      externalId: ev.externalId,
      direction: ev.fromMe ? "out" : "in",
      kind: ev.media?.kind ?? "text",
      body: ev.body,
      mediaPath: ev.media ? `provider:${ev.media.ref}` : null,
      status: ev.fromMe ? "sent" : "received",
      origin: ev.fromMe ? "phone" : null,
      senderName: ev.senderName ?? null,
      senderPhone: ev.senderPhone ?? null,
      createdAt: ev.at,
    })
    .onConflictDoNothing({ target: [s.message.companyId, s.message.externalId] })
    .returning({ id: s.message.id });
  const duplicate = inserted.length === 0;
  if (!duplicate && !ev.fromMe && !history) {
    await tx.update(s.conversation).set({ unreadCount: sql`${s.conversation.unreadCount} + 1` }).where(eq(s.conversation.id, conv.id));
  }
  if (!duplicate && ev.fromMe && !history) await readOnPhone(tx, conv.id, ev.at, ev.at, true);
  if (!duplicate && !history) await tx.execute(sql`select pg_notify('inbox', ${JSON.stringify({ conversationId: conv.id, contactId: contact.id })})`);
  return { kind: "message", conversationId: conv.id, contactId: contact.id, messageId: inserted[0]?.id ?? null, isNewContact: false, duplicate };
}
