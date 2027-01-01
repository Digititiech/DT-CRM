import { and, eq, isNotNull, isNull, or, gt, lt, lte, sql } from "drizzle-orm";
import { withSystem, type Db } from "@/db/client";
import * as s from "@/db/schema";
import type { MessagingProvider, StoredMessage } from "@/lib/messaging/types";
import { lidFromJid, phoneFromJid } from "@/lib/messaging/gowa";
import { ingestEvent } from "./ingest";

const CHAT_PAGE = 50;
const MESSAGE_PAGE = 100;

export type SyncCounts = { chats: number; skippedChats: number; messages: number; stored: number };

/**
 * Pulls the chats WhatsApp gave the linked number (history sync) into the CRM.
 * Safe to run again: messages are matched by their WhatsApp id. History is
 * stored quietly (no unread counts, alerts or automations).
 */
export async function syncNumberHistory(companyId: string, numberId: string, provider: MessagingProvider, db?: Db, log: (m: string) => void = () => {}): Promise<SyncCounts> {
  const [n] = await withSystem(companyId, (tx) => tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.id, numberId)), db);
  if (!n?.deviceId) throw new Error("number not linked");
  const counts: SyncCounts = { chats: 0, skippedChats: 0, messages: 0, stored: 0 };
  const started = new Date();
  for (let offset = 0; ; offset += CHAT_PAGE) {
    const { chats, total } = await provider.listChats(n.deviceId, offset, CHAT_PAGE);
    for (const chat of chats) {
      const [server] = chat.jid.split("@").slice(1);
      if (server !== "s.whatsapp.net" && server !== "lid") continue; // groups, channels, status
      const msgs: StoredMessage[] = [];
      for (let mo = 0; ; mo += MESSAGE_PAGE) {
        const page = await provider.listChatMessages(n.deviceId, chat.jid, mo, MESSAGE_PAGE);
        msgs.push(...page.messages);
        if (page.messages.length < MESSAGE_PAGE || msgs.length >= page.total) break;
      }
      // The customer's phone: from the chat id, else from one of their messages, else a learned LID.
      const lid = lidFromJid(chat.jid);
      let phone = phoneFromJid(chat.jid);
      if (!phone) for (const m of msgs) if (!m.fromMe && (phone = phoneFromJid(m.senderJid))) break;
      if (!phone && lid) {
        const [known] = await withSystem(companyId, (tx) => tx.select({ phone: s.whatsappLid.phone }).from(s.whatsappLid).where(eq(s.whatsappLid.lid, lid)), db);
        phone = known?.phone ?? null;
      }
      if (!phone || phone === n.phone) {
        counts.skippedChats++;
        continue;
      }
      counts.chats++;
      await withSystem(companyId, async (tx) => {
        for (const m of msgs.sort((a, b) => a.at.getTime() - b.at.getTime())) {
          counts.messages++;
          const r = await ingestEvent(
            tx,
            { type: "message", deviceId: n.deviceId, devicePhone: n.phone, externalId: m.id, contactPhone: phone, contactLid: lid, contactName: chat.name, fromMe: m.fromMe, at: m.at, body: m.body, media: m.media },
            { history: true, numberId: n.id },
          );
          if (r.kind === "message" && !r.duplicate) counts.stored++;
        }
        // History never leaves old chats unread or pushed to the top beyond their real time.
      }, db);
    }
    log(`history ${n.label}: ${offset + chats.length}/${total} chats read, ${counts.stored} new messages`);
    if (chats.length < CHAT_PAGE || offset + CHAT_PAGE >= total) break;
  }
  // The phone keeps sending history for a while after linking: one follow-up pass 30 minutes after the first.
  await withSystem(
    companyId,
    (tx) =>
      tx
        .update(s.whatsappNumber)
        .set({ lastSyncAt: started, historySyncedAt: started, ...(n.historySyncedAt ? {} : { historyRequestedAt: new Date(started.getTime() + 30 * 60_000) }) })
        .where(eq(s.whatsappNumber.id, numberId)),
    db,
  );
  return counts;
}

/** Linked numbers whose history was never pulled, or an admin asked again. */
export async function numbersNeedingHistory(companyId: string, db?: Db) {
  return withSystem(
    companyId,
    (tx) =>
      tx
        .select({ id: s.whatsappNumber.id })
        .from(s.whatsappNumber)
        .where(
          and(
            isNotNull(s.whatsappNumber.deviceId),
            eq(s.whatsappNumber.status, "connected"),
            or(
              // first pass, once the link has settled for 3 minutes
              and(isNull(s.whatsappNumber.historySyncedAt), lt(s.whatsappNumber.lastStatusAt, sql`now() - interval '3 minutes'`)),
              // asked again (button or the follow-up pass), and that time has come
              and(gt(s.whatsappNumber.historyRequestedAt, s.whatsappNumber.historySyncedAt), lte(s.whatsappNumber.historyRequestedAt, sql`now()`)),
            ),
          ),
        ),
    db,
  );
}

/** Admin button: pull the history again on the next worker pass. */
export async function requestHistorySync(companyId: string, numberId: string, db?: Db) {
  await withSystem(companyId, (tx) => tx.update(s.whatsappNumber).set({ historyRequestedAt: sql`now()` }).where(eq(s.whatsappNumber.id, numberId)), db);
}

const CATCH_CHATS = 50;
const CATCH_MESSAGES = 30;

/**
 * Catch-up after a restart: WhatsApp's webhook gives up after a few seconds, so
 * messages that arrive while the app restarts (a deploy) never reach us. This
 * reads the chats that moved since `since` and stores what is missing as LIVE
 * messages (unread, routing, alerts, automations), exactly as if the webhook had
 * delivered them. Messages we already have are matched by their WhatsApp id.
 */
export async function catchUpNumber(companyId: string, numberId: string, provider: MessagingProvider, since: Date, db?: Db): Promise<number> {
  const [n] = await withSystem(companyId, (tx) => tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.id, numberId)), db);
  if (!n?.deviceId || n.status !== "connected") return 0;
  let stored = 0;
  const started = new Date();
  const moved: Awaited<ReturnType<MessagingProvider["listChats"]>>["chats"] = [];
  for (let offset = 0; offset < CATCH_CHATS * 10; offset += CATCH_CHATS) {
    const { chats } = await provider.listChats(n.deviceId, offset, CATCH_CHATS); // newest first
    const recent = chats.filter((c) => !c.lastMessageAt || c.lastMessageAt >= since);
    moved.push(...recent);
    if (chats.length < CATCH_CHATS || recent.length < chats.length) break;
  }
  for (const chat of moved) {
    const [server] = chat.jid.split("@").slice(1);
    if (server !== "s.whatsapp.net" && server !== "lid") continue;
    let page = await provider.listChatMessages(n.deviceId, chat.jid, 0, CATCH_MESSAGES);
    const asc = page.messages.length > 1 && page.messages[0].at < page.messages[page.messages.length - 1].at;
    if (asc && page.total > CATCH_MESSAGES) page = await provider.listChatMessages(n.deviceId, chat.jid, page.total - CATCH_MESSAGES, CATCH_MESSAGES);
    const msgs = page.messages.filter((m) => m.at >= since).sort((a, b) => a.at.getTime() - b.at.getTime());
    if (!msgs.length) continue;
    const lid = lidFromJid(chat.jid);
    let phone = phoneFromJid(chat.jid);
    if (!phone) for (const m of msgs) if (!m.fromMe && (phone = phoneFromJid(m.senderJid))) break;
    if (!phone && lid) {
      const [known] = await withSystem(companyId, (tx) => tx.select({ phone: s.whatsappLid.phone }).from(s.whatsappLid).where(eq(s.whatsappLid.lid, lid)), db);
      phone = known?.phone ?? null;
    }
    if (!phone || phone === n.phone) continue;
    await withSystem(companyId, async (tx) => {
      for (const m of msgs) {
        const r = await ingestEvent(tx, { type: "message", deviceId: n.deviceId, devicePhone: n.phone, externalId: m.id, contactPhone: phone, contactLid: lid, contactName: chat.name, fromMe: m.fromMe, at: m.at, body: m.body, media: m.media }, { numberId: n.id });
        if (r.kind === "message" && !r.duplicate) stored++;
      }
    }, db);
  }
  await withSystem(companyId, (tx) => tx.update(s.whatsappNumber).set({ lastSyncAt: started }).where(eq(s.whatsappNumber.id, numberId)), db);
  return stored;
}
