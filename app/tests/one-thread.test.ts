import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appDb, CO, OTHER_CO, ownerDb, resetData } from "./helpers";
import { getPool, withActor, withSystem } from "../src/db/client";
import * as s from "../src/db/schema";
import { mergeContacts } from "../src/lib/contacts/merge";
import { ingestEvent } from "../src/lib/inbox/ingest";
import { openedThread, sendReceipts, setRead, unreadTotals } from "../src/lib/inbox/reads";
import { getThread, listConversations, searchCustomers, sendInConversation } from "../src/lib/inbox/service";
import { chatForContact } from "../src/lib/inbox/start";
import { GowaProvider } from "../src/lib/messaging/gowa";
import { setMessagingForTests } from "../src/lib/messaging";
import type { InboundEvent, MessagingProvider } from "../src/lib/messaging/types";
import { processAutomations } from "../src/lib/automation/engine";

const app = appDb();
const owner = ownerDb();
const boss = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
const ali = { kind: "user", userId: "ali", role: "agent", companyId: CO } as const;
const sara = { kind: "user", userId: "sara", role: "agent", companyId: CO } as const;
const sent: { device: string; to: string; text?: string; voice?: boolean; reply?: string | null }[] = [];
const fake = {
  sendText: async (device: string, to: string, text: string, o?: { replyToExternalId?: string | null }) => { sent.push({ device, to, text, reply: o?.replyToExternalId }); return { externalId: `out-${sent.length}` }; },
  sendMedia: async (device: string, to: string, m: { voice?: boolean }, o?: { replyToExternalId?: string | null }) => { sent.push({ device, to, voice: m.voice, reply: o?.replyToExternalId }); return { externalId: `out-${sent.length}` }; },
  markRead: async (device: string, chat: string, id: string) => { if (offline) throw new Error("offline"); ticks.push([device, chat, id]); },
} as unknown as MessagingProvider;
const ticks: string[][] = [];
let offline = false;

let nAli: string, nSara: string, nCs: string, contact: string;
let k = 0;
const PHONE = "971509990001";
const write = (device: string, over: Partial<Extract<InboundEvent, { type: "message" }>> = {}) =>
  withSystem(CO, (tx) => ingestEvent(tx, { type: "message", deviceId: device, devicePhone: null, externalId: `in-${++k}`, contactPhone: PHONE, contactName: "مريم", fromMe: false, at: new Date(Date.UTC(2026, 0, 5, 8, 0, k)), body: `m${k}`, media: null, ...over }), app.db);
const ack = (ids: string[], status: "delivered" | "read", at: Date) => withSystem(CO, (tx) => ingestEvent(tx, { type: "ack", deviceId: "d-ali", devicePhone: null, externalIds: ids, status, at }), app.db);
const idOf = async () => (await owner.pool.query(`SELECT id FROM contact WHERE phone = $1 AND company_id = $2`, [PHONE, CO])).rows[0].id as string;
const setOwner = (userId: string | null) => withActor(boss, (tx) => tx.update(s.contact).set({ ownerUserId: userId }).where(eq(s.contact.id, contact)), app.db);
const unread = async (a: Parameters<typeof listConversations>[0]) => (await listConversations(a)).find((r) => r.contactId === contact)?.unread;

beforeAll(() => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef";
  process.env.FILES_DIR = mkdtempSync(path.join(tmpdir(), "dtcrm-files-"));
  setMessagingForTests(fake);
});
beforeEach(async () => {
  sent.length = 0;
  ticks.length = 0;
  offline = false;
  k = 0;
  await resetData(owner.pool);
  for (const [id, role] of [["ali", "agent"], ["sara", "agent"], ["cs", "agent"], ["boss", "admin"]] as const) await owner.db.insert(s.user).values({ id, name: id, email: `${id}@x.test`, role });
  const num = async (phone: string, label: string, type: "sales" | "customer_service", ownerUserId: string | null, deviceId: string) => (await owner.db.insert(s.whatsappNumber).values({ phone, label, type, ownerUserId, deviceId, status: "connected" }).returning())[0].id;
  nAli = await num("971500000001", "علي", "sales", "ali", "d-ali");
  nSara = await num("971500000002", "سارة", "sales", "sara", "d-sara");
  nCs = await num("971500000009", "الخدمة", "customer_service", null, "d-cs");
  await owner.db.insert(s.numberHandler).values({ numberId: nCs, userId: "cs" });
  await write("d-ali"); // Ali's customer
  contact = await idOf();
});
afterAll(async () => {
  setMessagingForTests(null);
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("one thread per customer", () => {
  it("whatever number they write to, there is one row and one timeline, each message with its number", async () => {
    await write("d-cs");
    await write("d-sara");
    const list = await listConversations(boss);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ contactId: contact, unread: 3 });
    expect(list[0].numbers.map((n) => n.label).sort()).toEqual(["الخدمة", "سارة", "علي"].sort());
    for (const id of list[0].legIds) {
      const t = (await getThread(boss, id))!;
      expect(t.messages.map((m) => m.body)).toEqual(["m1", "m2", "m3"]);
      expect(t.channels).toHaveLength(3);
    }
  });

  it("the responsible employee sees all of it; others and other companies see nothing", async () => {
    await write("d-cs");
    const id = (await listConversations(boss))[0].id;
    expect((await getThread(ali, id))!.messages).toHaveLength(2);
    expect(await getThread(sara, id)).toBeNull();
    // A follower knows the customer, not their chats.
    await owner.db.insert(s.contactFollower).values({ contactId: contact, userId: "sara" }).onConflictDoNothing();
    expect(await getThread(sara, id)).toBeNull();
    expect(await getThread({ ...boss, companyId: OTHER_CO }, id)).toBeNull();
    expect(await listConversations({ ...boss, companyId: OTHER_CO })).toHaveLength(0);
  });

  it("a new responsible gets the whole history and answers from their own number, in the same thread", async () => {
    await setOwner("sara");
    const id = (await listConversations(sara))[0].id;
    expect((await getThread(sara, id))!.sendFrom).toBe(nSara);
    await sendInConversation(sara, id, { kind: "text", text: "أنا سارة" });
    expect(sent).toEqual([{ device: "d-sara", to: PHONE, text: "أنا سارة", reply: null }]);
    expect(await listConversations(sara)).toHaveLength(1);
    expect((await getThread(sara, id))!.messages.map((m) => m.body)).toEqual(["m1", "أنا سارة"]);
    await expect(sendInConversation(sara, id, { kind: "text", text: "x" }, { fromNumberId: nAli })).rejects.toThrow("not assigned");
    // Ali is no longer responsible: the thread is not his any more.
    expect(await listConversations(ali)).toHaveLength(0);
  });

  it("answers on the number the customer last wrote to, and quotes only inside the same chat", async () => {
    await write("d-sara");
    const t = (await getThread(boss, (await listConversations(boss))[0].id))!;
    expect(t.sendFrom).toBe(nSara);
    const [first, second] = t.messages;
    await sendInConversation(boss, t.conv.id, { kind: "text", text: "a" }, { replyToId: second.id, fromNumberId: nSara });
    await sendInConversation(boss, t.conv.id, { kind: "text", text: "b" }, { replyToId: first.id, fromNumberId: nSara });
    expect(sent.map((x) => x.reply)).toEqual([second.externalId, null]);
  });

  it("opening the chat again makes no new one", async () => {
    const before = (await owner.pool.query(`SELECT count(*)::int n FROM conversation`)).rows[0].n;
    expect(await chatForContact(boss, contact)).toBe((await listConversations(boss))[0].id);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM conversation`)).rows[0].n).toBe(before);
  });

  it("a second phone merged into the customer stays in the thread, and is answered on that phone", async () => {
    await write("d-ali", { contactPhone: "971509990002" });
    const other = (await owner.pool.query(`SELECT id FROM contact WHERE phone = '971509990002'`)).rows[0].id;
    await mergeContacts(boss, contact, other);
    await write("d-ali", { contactPhone: "971509990002", body: "من الثاني" });
    expect((await owner.pool.query(`SELECT count(*)::int n FROM contact`)).rows[0].n).toBe(1);
    const [row] = await listConversations(boss);
    const t = (await getThread(boss, row.id))!;
    expect(t.messages.at(-1)!.body).toBe("من الثاني");
    await sendInConversation(boss, t.messages.at(-1)!.conversationId, { kind: "text", text: "رد" });
    expect(sent[0].to).toBe("971509990002");
  });
});

describe("unread count", () => {
  it("a manager looking changes nothing; the responsible opening it clears it for both and is named", async () => {
    await write("d-cs");
    const id = (await listConversations(boss))[0].id;
    expect(await unreadTotals(boss)).toEqual({ messages: 2, chats: 1 });
    await openedThread(boss, id);
    expect(await unread(boss)).toBe(2);
    await openedThread(ali, id);
    expect(await unread(boss)).toBe(0);
    expect(await unreadTotals(ali)).toEqual({ messages: 0, chats: 0 });
    const m = (await getThread(boss, id))!.messages;
    expect(m.map((x) => [x.readByUserId, x.readVia])).toEqual([["ali", "app"], ["ali", "app"]]);
    expect(m[0].readAt).toBeInstanceOf(Date);
  });

  it("a customer with no responsible is read by whoever opens the chat", async () => {
    await setOwner(null);
    await openedThread(boss, (await listConversations(boss))[0].id);
    expect(await unread(boss)).toBe(0);
  });

  it("answering, or the button, clears it too", async () => {
    const id = (await listConversations(boss))[0].id;
    await sendInConversation(boss, id, { kind: "text", text: "رد المدير" });
    expect(await unread(ali)).toBe(0);
    await write("d-ali");
    expect(await unread(ali)).toBe(1);
    await setRead(boss, [id], true);
    expect(await unread(ali)).toBe(0);
  });

  it("reading on the responsible's phone clears it up to that message; someone else's phone does not", async () => {
    await write("d-ali"); // in-2
    await write("d-ali"); // in-3
    await ack(["in-1", "in-2"], "read", new Date("2026-01-05T09:00:00Z"));
    expect(await unread(boss)).toBe(1);
    const m = (await getThread(boss, (await listConversations(boss))[0].id))!.messages;
    expect(m.map((x) => x.readVia)).toEqual(["phone", "phone", null]);
    await write("d-sara"); // in-4, on Sara's phone; Ali is responsible
    await ack(["in-4"], "read", new Date("2026-01-05T09:05:00Z"));
    expect(await unread(boss)).toBe(2);
  });
});

describe("customer service with all chats", () => {
  const cs = { kind: "user", userId: "cs", role: "agent", companyId: CO, allChats: true } as const;
  it("sees the whole thread once the customer writes to their number, not before, and answers from it only", async () => {
    const id = (await listConversations(boss))[0].id;
    expect(await getThread(cs, id)).toBeNull();
    expect(await chatForContact(cs, contact)).toBeNull();
    await write("d-cs");
    const t = (await getThread(cs, id))!;
    expect(t.messages.map((m) => m.body)).toEqual(["m1", "m2"]);
    expect(t.sendFrom).toBe(nCs);
    expect(await chatForContact(cs, contact)).not.toBeNull();
    await expect(sendInConversation(cs, id, { kind: "text", text: "x" }, { fromNumberId: nAli })).rejects.toThrow("not assigned");
    // Without the permission, nothing.
    expect(await getThread({ ...cs, allChats: false }, id)).toBeNull();
    // Looking is not the responsible's reading.
    await openedThread(cs, id);
    expect(await unread(boss)).toBe(2);
  });
  it("old history alone opens nothing", async () => {
    await owner.pool.query(`UPDATE whatsapp_number SET status = 'archive' WHERE id = $1`, [nAli]);
    expect((await listConversations(cs)).map((r) => r.contactId)).toEqual([]);
    // Not by search, by address, by the messages themselves, nor with "sees all customers" on top.
    const id = (await listConversations(boss))[0].id;
    for (const who of [cs, { ...cs, seeAll: true }, sara, { ...sara, seeAll: true }]) {
      expect(await listConversations(who)).toEqual([]);
      expect(await getThread(who, id)).toBeNull();
      expect(await withActor(who, (tx) => tx.select().from(s.message), app.db)).toEqual([]);
    }
    expect(await searchCustomers(cs, "مريم")).toEqual([]);
    expect((await getThread(ali, id))!.messages).toHaveLength(1); // the responsible keeps it
  });
  it("the groups of a deleted number stay with managers", async () => {
    const [g] = await owner.db.insert(s.contact).values({ phone: "120363@g.us", name: "مجموعة", isGroup: true }).returning();
    await owner.db.insert(s.conversation).values({ contactId: g.id, numberId: nCs });
    const sees = async (a: Parameters<typeof withActor>[0]) => (await withActor(a, (tx) => tx.select().from(s.conversation).where(eq(s.conversation.contactId, g.id)), app.db)).length;
    expect([await sees(cs), await sees(sara), await sees(boss)]).toEqual([1, 0, 1]);
    await owner.pool.query(`UPDATE whatsapp_number SET status = 'archive' WHERE id = $1`, [nCs]);
    expect([await sees(cs), await sees(sara), await sees({ ...sara, seeAll: true }), await sees(boss)]).toEqual([0, 0, 0, 1]);
  });
});

describe("blue ticks", () => {
  it("go to the customer when the responsible reads, once, on the number they wrote to; not when a manager looks", async () => {
    await write("d-cs");
    const id = (await listConversations(boss))[0].id;
    await openedThread(boss, id);
    expect(await sendReceipts(CO, app.db, new Date(Date.now() + 1000))).toBe(0);
    await openedThread(ali, id);
    expect(await sendReceipts(CO, app.db, new Date(Date.now() + 1000))).toBe(2);
    expect(ticks.sort()).toEqual([["d-ali", PHONE, "in-1"], ["d-cs", PHONE, "in-2"]]);
    expect(await sendReceipts(CO, app.db, new Date(Date.now() + 1000))).toBe(0);
  });
  it("wait for a number that is offline, and are not repeated for what was read on the phone", async () => {
    offline = true;
    await openedThread(ali, (await listConversations(ali))[0].id);
    expect(await sendReceipts(CO, app.db, new Date(Date.now() + 1000))).toBe(0);
    offline = false;
    expect(await sendReceipts(CO, app.db, new Date(Date.now() + 1000))).toBe(0); // not yet time to try again
    expect(await sendReceipts(CO, app.db, new Date(Date.now() + 6 * 60e3))).toBe(1);
    await write("d-ali");
    await ack(["in-2"], "read", new Date());
    expect(await sendReceipts(CO, app.db, new Date(Date.now() + 1000))).toBe(0);
  });
});

describe("marking picked chats", () => {
  it("changes only the picked ones, and only chats the person can see", async () => {
    await write("d-ali", { contactPhone: "971509990003" });
    await write("d-sara", { contactPhone: "971509990004" });
    const rows = await listConversations(boss);
    const of = (p: string) => rows.find((r) => r.contactPhone === p)!;
    expect(await setRead(ali, [of(PHONE).id, of("971509990004").id], true)).toBe(1);
    const now = new Map((await listConversations(boss)).map((r) => [r.contactPhone, r.unread]));
    expect([now.get(PHONE), now.get("971509990003"), now.get("971509990004")]).toEqual([0, 1, 1]);
    await setRead(ali, [of(PHONE).id], false);
    expect(await unread(boss)).toBe(1);
  });
});

describe("what happened to our message", () => {
  it("keeps the time it was delivered and read, and a late receipt never takes a step back", async () => {
    const id = (await listConversations(ali))[0].id;
    await sendInConversation(ali, id, { kind: "text", text: "أهلاً" });
    await ack(["out-1"], "read", new Date("2026-01-05T10:05:00Z"));
    await ack(["out-1"], "delivered", new Date("2026-01-05T10:06:00Z"));
    const m = (await getThread(ali, id))!.messages.at(-1)!;
    expect(m).toMatchObject({ status: "read", sentByUserId: "ali" });
    expect(m.readAt!.toISOString()).toBe("2026-01-05T10:05:00.000Z");
    expect(m.deliveredAt!.toISOString()).toBe("2026-01-05T10:05:00.000Z");
  });
});

describe("voice notes", () => {
  it("are sent as voice from the employee's number and keep their length", async () => {
    const id = (await listConversations(ali))[0].id;
    await sendInConversation(ali, id, { kind: "audio", voice: true, seconds: 12.4, data: Buffer.from("x"), filename: "voice.webm", mime: "audio/webm" });
    expect(sent[0]).toMatchObject({ device: "d-ali", to: PHONE, voice: true });
    expect((await getThread(ali, id))!.messages.at(-1)).toMatchObject({ kind: "audio", voice: true, durationSec: 12, status: "sent" });
  });

  it("reach WhatsApp as a voice note with a type the gateway accepts", async () => {
    let form: FormData | undefined;
    const gowa = new GowaProvider("http://gowa.test", "u:p", (async (_u: unknown, init?: RequestInit) => { form = init?.body as FormData; return Response.json({ code: "SUCCESS", results: { message_id: "v1" } }); }) as typeof fetch);
    await gowa.sendMedia("d", PHONE, { kind: "audio", voice: true, data: Buffer.from("x"), filename: "a.webm", mime: "audio/webm;codecs=opus" }, { replyToExternalId: "q1" });
    expect(form!.get("ptt")).toBe("true");
    expect((form!.get("audio") as File).type).toBe("audio/mp4");
    expect((form!.get("audio") as File).name).toBe("a.webm"); // the real type is read from the name and the file
    expect(form!.get("reply_message_id")).toBe("q1");
    await gowa.sendMedia("d", PHONE, { kind: "audio", data: Buffer.from("x"), filename: "a.mp3", mime: "audio/mpeg" });
    expect(form!.get("ptt")).toBeNull();
  });
});

describe("the number an automatic message goes from", () => {
  const go = async (from: string | undefined) => {
    await owner.pool.query(`DELETE FROM automation_rule`);
    await owner.pool.query(`INSERT INTO automation_rule (company_id, name, trigger, active, actions) VALUES ($1,'r','message.received',true,$2)`, [CO, JSON.stringify([{ type: "send_text", text: "تلقائي", ...(from ? { from } : {}) }])]);
    await owner.pool.query(`DELETE FROM automation_job`);
    await owner.pool.query(`INSERT INTO automation_job (company_id, event, payload, run_at) VALUES ($1,'message.received',$2,now() - interval '1 minute')`, [CO, JSON.stringify({ contactId: contact })]);
    await processAutomations(CO, app.db, { random: () => 0.5 });
    const r = (await owner.pool.query(`SELECT c.number_id FROM message m JOIN conversation c ON c.id = m.conversation_id WHERE m.body = 'تلقائي'`)).rows.map((x) => x.number_id);
    await owner.pool.query(`DELETE FROM message WHERE body = 'تلقائي'`);
    return r;
  };
  it("the customer's chat, the responsible's own number, or the chosen one", async () => {
    await setOwner("sara");
    expect(await go(undefined)).toEqual([nAli]);
    expect(await go("owner")).toEqual([nSara]);
    expect(await go(nCs)).toEqual([nCs]);
    // Still one thread.
    expect(await listConversations(boss)).toHaveLength(1);
  });
  it("never swaps a chosen number that is gone for another; falls back to the chat when the responsible has none", async () => {
    await setOwner("boss");
    expect(await go("owner")).toEqual([nAli]);
    await owner.pool.query(`UPDATE whatsapp_number SET status = 'archive' WHERE id = $1`, [nCs]);
    expect(await go(nCs)).toEqual([]);
  });
});

describe("other addresses", () => {
  it("belong to their company only", async () => {
    await owner.db.insert(s.contactPhone).values({ phone: "971500001111", contactId: contact });
    expect(await withActor(boss, (tx) => tx.select().from(s.contactPhone), app.db)).toHaveLength(1);
    expect(await withActor(sara, (tx) => tx.select().from(s.contactPhone), app.db)).toHaveLength(0);
    expect(await withActor({ ...boss, companyId: OTHER_CO }, (tx) => tx.select().from(s.contactPhone), app.db)).toHaveLength(0);
  });
});
