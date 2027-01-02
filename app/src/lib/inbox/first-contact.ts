import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { Actor, Tx } from "@/db/client";
import * as s from "@/db/schema";
import { channelOf, type Channel } from "@/lib/channels";
import { maySend, type MetaChannel } from "@/lib/meta/window";
import { DEFAULT_PRESET, PRESETS, type Permissions } from "@/lib/permissions/features";
import { getCompanySettings } from "@/lib/settings/company";

/**
 * Writing first (owner, 2027-01-02). Two rules, both checked here on the server for every message an employee sends:
 *  - official channels: outside the customer's 24 hours only a template Meta approved goes out (lib/meta/window.ts);
 *  - WhatsApp QR: someone who never wrote to the company is the main cause of a ban, so a number opens only so many such
 *    chats a day, with a pause between two, and stops after a few messages nobody answered.
 * Customers who have written before are never held back. Campaigns and automations have limits of their own.
 */
const perms = (p: unknown): Permissions => (p && Object.keys(p as object).length ? (p as Permissions) : {});

/** May this person begin a chat with a customer who has none? */
export async function mayStart(tx: Tx, actor: Actor): Promise<boolean> {
  if (actor.kind === "system") return true;
  const [u] = await tx.select({ p: s.user.permissions }).from(s.user).where(eq(s.user.id, actor.userId));
  const own = perms(u?.p).inbox;
  if (actor.role !== "agent") return !own || (own.level === "write" && own.extras?.start_chat === true); // no matrix = everything
  const mine = Object.keys(perms(u?.p)).length ? own : PRESETS[DEFAULT_PRESET].inbox;
  return mine?.level === "write" && mine.extras?.start_chat === true;
}

/** Since when "today" counts, in the company's own time. */
async function dayStart(tx: Tx, zone: string) {
  const r = await tx.execute<{ at: Date }>(sql`SELECT date_trunc('day', now() AT TIME ZONE ${zone}) AT TIME ZONE ${zone} AS at`);
  return new Date(r.rows[0].at);
}

export async function usage(tx: Tx, numberId: string) {
  const cs = await getCompanySettings(tx);
  const r = await tx.execute<{ n: number; last_at: Date | null }>(sql`SELECT n, last_at FROM app.new_chat_usage(${numberId}::uuid, ${(await dayStart(tx, cs.region.timeZone)).toISOString()}::timestamptz)`);
  return { used: Number(r.rows[0]?.n ?? 0), lastAt: r.rows[0]?.last_at ? new Date(r.rows[0].last_at) : null, cap: cs.campaigns.newChatsPerDay, gapSec: cs.campaigns.newChatGapSec, maxUnanswered: cs.campaigns.newChatMaxUnanswered };
}

/** Has this customer ever written to us, on any channel? */
export async function everWrote(tx: Tx, contactId: string) {
  const [m] = await tx.select({ at: s.message.createdAt }).from(s.message).innerJoin(s.conversation, eq(s.conversation.id, s.message.conversationId)).where(and(eq(s.conversation.contactId, contactId), eq(s.message.direction, "in"))).limit(1);
  return !!m;
}

/** The official channels' answer for one number, right now. */
export async function officialCheck(tx: Tx, contactId: string, numberId: string, channel: Channel) {
  const [last] = await tx.select({ at: s.message.createdAt }).from(s.message).innerJoin(s.conversation, eq(s.conversation.id, s.message.conversationId))
    .where(and(eq(s.conversation.contactId, contactId), eq(s.conversation.numberId, numberId), eq(s.message.direction, "in"))).orderBy(desc(s.message.createdAt)).limit(1);
  return maySend({ channel: channel as MetaChannel, lastInboundAt: last?.at ?? null, humanAgent: false }, "human");
}

/** Throws a code the chat turns into words; called in the same transaction that writes the message. */
export async function assertMayWrite(tx: Tx, actor: Actor, contactId: string, numberId: string, now = new Date()) {
  const [n] = await tx.select({ type: s.whatsappNumber.type }).from(s.whatsappNumber).where(eq(s.whatsappNumber.id, numberId));
  const channel = n ? channelOf(n.type) : "email";
  if (channel === "email") return;
  if (channel !== "whatsapp_qr") {
    const ok = await officialCheck(tx, contactId, numberId, channel);
    if (!ok.ok) throw new Error(ok.reason);
    return;
  }
  const [c] = await tx.select({ isGroup: s.contact.isGroup, dnd: s.contact.dnd }).from(s.contact).where(eq(s.contact.id, contactId));
  if (!c || c.isGroup || (await everWrote(tx, contactId))) return;
  if (c.dnd) throw new Error("customer_dnd");
  // One opening at a time per number, or two people at the same second would both pass.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`new-chat:${numberId}`}))`);
  // Unanswered counts what staff wrote in the last week; campaigns and automations are not theirs to answer for.
  const [before] = await tx.select({ n: sql<number>`count(*)::int`, recent: sql<number>`(count(*) FILTER (WHERE ${s.message.createdAt} > now() - interval '7 days' AND (${s.message.origin} IS NULL OR ${s.message.origin} = 'phone')))::int` }).from(s.message).innerJoin(s.conversation, eq(s.conversation.id, s.message.conversationId))
    .where(and(eq(s.conversation.contactId, contactId), eq(s.message.direction, "out"), ne(s.message.kind, "note"), ne(s.message.status, "failed")));
  const u = await usage(tx, numberId);
  if (before.recent >= u.maxUnanswered) throw new Error(`new_chat_unanswered:${u.maxUnanswered}`);
  if (before.n > 0) return; // already opened; a second line is not a new person
  if (!(await mayStart(tx, actor))) throw new Error("new_chat_permission");
  if (u.used >= u.cap) throw new Error(`new_chat_cap:${u.cap}`);
  const wait = u.lastAt ? Math.ceil((u.lastAt.getTime() + u.gapSec * 1000 - now.getTime()) / 1000) : 0;
  if (wait > 0) throw new Error(`new_chat_gap:${wait}`);
}

/**
 * A scheduled message, looked at again when its time comes: things may have changed since it was written. Gives a reason to
 * stop it, or a later time when another first message has just left the same number in this round (`opened`).
 */
export async function recheckScheduled(tx: Tx, messageId: string, now: Date, opened: Map<string, number>): Promise<{ stop?: string; later?: Date }> {
  const [m] = await tx.select({ contactId: s.conversation.contactId, numberId: s.conversation.numberId, type: s.whatsappNumber.type, isGroup: s.contact.isGroup, dnd: s.contact.dnd, origin: s.message.origin })
    .from(s.message).innerJoin(s.conversation, eq(s.conversation.id, s.message.conversationId)).innerJoin(s.contact, eq(s.contact.id, s.conversation.contactId))
    .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.conversation.numberId)).where(eq(s.message.id, messageId));
  if (!m || m.isGroup || m.origin) return {};
  const channel = channelOf(m.type);
  if (channel === "email") return {};
  if (channel !== "whatsapp_qr") {
    const ok = await officialCheck(tx, m.contactId, m.numberId, channel);
    return ok.ok ? {} : { stop: ok.reason };
  }
  if (await everWrote(tx, m.contactId)) return {};
  if (m.dnd) return { stop: "customer_dnd" };
  const gap = (await getCompanySettings(tx)).campaigns.newChatGapSec * 1000;
  const free = opened.get(m.numberId) ?? 0;
  if (free > now.getTime()) {
    opened.set(m.numberId, free + gap);
    return { later: new Date(free) };
  }
  opened.set(m.numberId, now.getTime() + gap);
  return {};
}

export type NumberChoice = { id: string; label: string; phone: string | null; channel: Channel; connected: boolean; current: boolean; isDefault: boolean; left: number | null; cap: number | null; needsTemplate: boolean };

/** What each number would mean for this customer: shown before choosing. */
export async function describeNumbers(tx: Tx, contactId: string, numbers: { id: string; label: string; phone: string | null; type: string; status: string }[], defaultId: string | null): Promise<NumberChoice[]> {
  const legs = numbers.length ? await tx.select({ n: s.conversation.numberId }).from(s.conversation).where(and(eq(s.conversation.contactId, contactId), inArray(s.conversation.numberId, numbers.map((x) => x.id)))) : [];
  const stranger = !(await everWrote(tx, contactId));
  const out: NumberChoice[] = [];
  for (const n of numbers) {
    const channel = channelOf(n.type);
    const u = channel === "whatsapp_qr" && stranger ? await usage(tx, n.id) : null;
    out.push({
      id: n.id, label: n.label, phone: n.phone, channel, connected: n.status === "connected", current: legs.some((l) => l.n === n.id), isDefault: n.id === defaultId,
      left: u ? Math.max(0, u.cap - u.used) : null, cap: u?.cap ?? null,
      needsTemplate: channel === "whatsapp_meta" && !(await officialCheck(tx, contactId, n.id, channel)).ok,
    });
  }
  return out;
}
