import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import * as s from "../src/db/schema";
import { withSystem } from "../src/db/client";
import { parseGowaWebhook } from "../src/lib/messaging/gowa";
import { ingestEvent } from "../src/lib/inbox/ingest";
import { checkConnections } from "../src/lib/monitor/connections";
import { syncNumberHistory, numbersNeedingHistory, catchUpNumber } from "../src/lib/inbox/history";
import type { MessagingProvider, StoredMessage } from "../src/lib/messaging/types";

const app = appDb();
const owner = ownerDb();
const secret = "s3cret";
const sign = (b: string) => `sha256=${createHmac("sha256", secret).update(b).digest("hex")}`;
const parse = (payload: object) => {
  const b = JSON.stringify({ event: "message", device_id: "971500000001@s.whatsapp.net", session_id: "d1", payload: { id: `m${Math.random()}`, timestamp: "2026-12-24T10:00:00Z", body: "hi", ...payload } });
  return parseGowaWebhook(b, sign(b), secret);
};
let numberId: string;

beforeEach(async () => {
  await resetData(owner.pool);
  await owner.db.insert(s.user).values({ id: "boss", name: "boss", email: "b@x.test", role: "admin" });
  [{ id: numberId }] = await owner.db.insert(s.whatsappNumber).values({ phone: null, label: "مبيعات", type: "customer_service", deviceId: "d1", status: "connected", lastStatusAt: new Date(Date.now() - 10 * 60_000) }).returning();
});
afterAll(async () => {
  await app.pool.end();
  await owner.pool.end();
});

describe("private ids (LID)", () => {
  it("a customer message in a LID chat uses the sender's phone, and the pair is learned", async () => {
    const ev = parse({ chat_id: "251556368777322@lid", from: "971501112233@s.whatsapp.net", from_lid: "251556368777322@lid", is_from_me: false });
    expect(ev).toMatchObject({ type: "message", contactPhone: "971501112233", contactLid: "251556368777322" });
    const r = await withSystem(CO, (tx) => ingestEvent(tx, ev), app.db);
    expect(r.kind).toBe("message");
    // Later, our own reply from the phone in the same LID chat finds the same customer.
    const mine = parse({ chat_id: "251556368777322@lid", from: "971500000001@s.whatsapp.net", is_from_me: true });
    expect(mine).toMatchObject({ contactPhone: null, contactLid: "251556368777322" });
    const r2 = await withSystem(CO, (tx) => ingestEvent(tx, mine), app.db);
    expect(r2).toMatchObject({ kind: "message", conversationId: (r as { conversationId: string }).conversationId });
  });

  it("an unknown LID is reported", async () => {
    const ev = parse({ chat_id: "999@lid", from: "999@lid", is_from_me: false });
    expect(await withSystem(CO, (tx) => ingestEvent(tx, ev), app.db)).toEqual({ kind: "ignored", reason: "private id without a known phone" });
  });

  it("a group message lands on the group's chat: no owner, no customer record for the sender, no automations", async () => {
    const r = await withSystem(CO, (tx) => ingestEvent(tx, parse({ chat_id: "1203@g.us", from: "971501112233@s.whatsapp.net", sender_display_name: "سالم" })), app.db);
    expect(r).toMatchObject({ kind: "message", isNewContact: false });
    const [g] = await owner.db.select().from(s.contact).where(eq(s.contact.phone, "1203@g.us"));
    expect(g).toMatchObject({ isGroup: true, ownerUserId: null, dnd: true });
    expect(await owner.db.select().from(s.contact).where(eq(s.contact.phone, "971501112233"))).toHaveLength(0);
    const [m] = await owner.db.select().from(s.message);
    expect(m).toMatchObject({ senderName: "سالم", senderPhone: "971501112233", direction: "in" });
    expect((await owner.pool.query(`select count(*)::int n from automation_job`)).rows[0].n).toBe(0);
    // a second message reuses the same chat
    const r2 = await withSystem(CO, (tx) => ingestEvent(tx, parse({ chat_id: "1203@g.us", from: "971509998877@s.whatsapp.net" })), app.db);
    expect((r2 as { conversationId: string }).conversationId).toBe((r as { conversationId: string }).conversationId);
  });
});

describe("linked phone", () => {
  it("is filled in from WhatsApp, not typed", async () => {
    const fake = { getStatus: async () => ({ connected: true, loggedIn: true, phone: "971500000001" }) } as unknown as MessagingProvider;
    await checkConnections(fake, app.db);
    expect((await owner.db.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.id, numberId)))[0].phone).toBe("971500000001");
  });
});

describe("history sync", () => {
  const m = (id: string, fromMe: boolean, min: number, sender: string | null = null): StoredMessage => ({ id, senderJid: sender, fromMe, at: new Date(Date.UTC(2026, 10, 1, 10, min)), body: id, media: null });
  const fake = {
    listChats: async (_d: string, offset: number) =>
      offset ? { chats: [], total: 3 } : { total: 3, chats: [{ jid: "971502220000@s.whatsapp.net", name: "مريم", lastMessageAt: null }, { jid: "8877@lid", name: "LID", lastMessageAt: null }, { jid: "1203@g.us", name: "group", lastMessageAt: null }] },
    listChatMessages: async (_d: string, jid: string) =>
      jid.startsWith("9715") ? { total: 2, messages: [m("h1", false, 1), m("h2", true, 2)] } : { total: 1, messages: [m("h3", false, 3, "971503330000@s.whatsapp.net")] },
  } as unknown as MessagingProvider;

  it("stores old chats quietly, once, and plans a follow-up pass", async () => {
    expect(await numbersNeedingHistory(CO, app.db)).toHaveLength(1);
    const c = await syncNumberHistory(CO, numberId, fake, app.db);
    expect(c).toEqual({ chats: 2, skippedChats: 0, messages: 3, stored: 3 });
    const convs = (await owner.pool.query(`SELECT unread_count FROM conversation`)).rows;
    expect(convs).toEqual([{ unread_count: 0 }, { unread_count: 0 }]);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM automation_job`)).rows[0].n).toBe(0);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM notification`)).rows[0].n).toBe(0);
    expect(await numbersNeedingHistory(CO, app.db)).toHaveLength(0); // follow-up is 30 minutes away
    expect(await syncNumberHistory(CO, numberId, fake, app.db)).toMatchObject({ stored: 0 }); // nothing twice
  });
});

describe("catch-up after a restart", () => {
  it("stores messages the webhook missed as live ones, once, and skips quiet chats", async () => {
    const now = Date.now();
    const at = (minAgo: number) => new Date(now - minAgo * 60_000);
    const msg = (id: string, minAgo: number): StoredMessage => ({ id, senderJid: null, fromMe: false, at: at(minAgo), body: id, media: null });
    const fake = {
      listChats: async () => ({ total: 2, chats: [{ jid: "971502220000@s.whatsapp.net", name: "مريم", lastMessageAt: at(2) }, { jid: "971503330000@s.whatsapp.net", name: "old", lastMessageAt: at(120) }] }),
      listChatMessages: async (_d: string, jid: string) => (jid.startsWith("9715022") ? { total: 3, messages: [msg("new2", 2), msg("new1", 4), msg("old1", 90)] } : { total: 1, messages: [msg("x", 120)] }),
    } as unknown as MessagingProvider;
    // the first missed message already came through the webhook
    await withSystem(CO, (tx) => ingestEvent(tx, { type: "message", deviceId: "d1", devicePhone: null, externalId: "new1", contactPhone: "971502220000", contactLid: null, contactName: "مريم", fromMe: false, at: at(4), body: "new1", media: null }), app.db);
    expect(await catchUpNumber(CO, numberId, fake, at(30), app.db)).toBe(1);
    expect((await owner.pool.query(`SELECT external_id FROM message ORDER BY created_at`)).rows.map((r) => r.external_id).sort()).toEqual(["new1", "new2"]);
    expect((await owner.pool.query(`SELECT unread_count FROM conversation`)).rows).toEqual([{ unread_count: 2 }]);
    expect(await catchUpNumber(CO, numberId, fake, at(30), app.db)).toBe(0);
  });
});
