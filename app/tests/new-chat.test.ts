import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appDb, CO, OTHER_CO, ownerDb, resetData } from "./helpers";
import { getPool, withSystem } from "../src/db/client";
import * as s from "../src/db/schema";
import { newChatOptions, startChat, chatForContact } from "../src/lib/inbox/start";
import { listConversations, resendMessage, sendDueScheduled, sendInConversation } from "../src/lib/inbox/service";
import { ingestEvent } from "../src/lib/inbox/ingest";
import { setMessagingForTests } from "../src/lib/messaging";
import type { MessagingProvider } from "../src/lib/messaging/types";
import { createApiKey } from "../src/lib/integrations/service";
import { POST as startApi } from "../src/app/api/v1/conversations/route";

const app = appDb();
const owner = ownerDb();
const boss = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
const ali = { kind: "user", userId: "ali", role: "agent", companyId: CO } as const;
const sara = { kind: "user", userId: "sara", role: "agent", companyId: CO } as const;
const out: string[] = [];
let broken = false;
const q = async (text: string, v: unknown[] = []) => (await owner.pool.query(text, v)).rows;
let nAli: string, nAli2: string, nSara: string, nOfficial: string;
const person = async (phone: string, ownerUserId: string | null = "ali", over = {}) => (await owner.db.insert(s.contact).values({ companyId: CO, phone, name: `c${phone.slice(-3)}`, ownerUserId, ...over }).returning())[0].id;
const limits = (v: object) => q(`INSERT INTO setting (company_id, key, value) VALUES ($1,'settings.campaigns',$2) ON CONFLICT (company_id, key) DO UPDATE SET value = excluded.value`, [CO, JSON.stringify({ batchSize: 10, intervalMin: 5, intervalMax: 10, dailyCap: 200, optOutKeywords: ["إلغاء"], ...v })]);
const inbound = (phone: string, deviceId: string) => withSystem(CO, (tx) => ingestEvent(tx, { type: "message", deviceId, devicePhone: null, externalId: `in-${phone}`, contactPhone: phone, contactName: "x", fromMe: false, at: new Date(), body: "مرحبا", media: null }), app.db);
const write = async (a: typeof ali | typeof boss, contact: string, number: string, text = "أهلاً") => sendInConversation(a, (await startChat(a, contact, number)).id, { kind: "text", text }, { fromNumberId: number });

beforeAll(() => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef";
  setMessagingForTests({ sendText: async (_d: string, to: string) => { if (broken) throw new Error("offline"); out.push(to); return { externalId: `o-${out.length}-${Math.random()}` }; } } as unknown as MessagingProvider);
});
beforeEach(async () => {
  out.length = 0;
  broken = false;
  await resetData(owner.pool);
  for (const [id, role] of [["ali", "agent"], ["sara", "agent"], ["boss", "admin"]] as const) await owner.db.insert(s.user).values({ id, name: id, email: `${id}@x.test`, role });
  const num = async (phone: string, type: string, ownerUserId: string | null, status = "connected") => (await owner.db.insert(s.whatsappNumber).values({ companyId: CO, phone, label: phone.slice(-2), type: type as "sales", ownerUserId, deviceId: `d-${phone.slice(-2)}`, status }).returning())[0].id;
  nAli = await num("971500000001", "sales", "ali");
  nAli2 = await num("971500000011", "sales", "ali");
  nSara = await num("971500000002", "sales", "sara");
  nOfficial = await num("971500000003", "whatsapp_meta", "ali");
  await limits({ newChatGapSec: 0 });
});
afterAll(async () => {
  setMessagingForTests(null);
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("new chat (owner, 2027-01-02)", () => {
  it("opens an empty chat on the chosen number; again, and from many at once, it is the same one; each start is logged once", async () => {
    const c = await person("971509990001");
    const many = await Promise.all([1, 2, 3, 4].map(() => startChat(ali, c, nAli)));
    expect(new Set(many.map((r) => r.id)).size).toBe(1);
    expect(many.filter((r) => r.created)).toHaveLength(1);
    expect(await startChat(boss, c, nAli)).toEqual({ id: many[0].id, created: false });
    expect(out).toEqual([]);
    expect((await q(`SELECT count(*)::int n FROM message`))[0].n).toBe(0);
    const log = await q(`SELECT actor_user_id, entity_id, data FROM audit_log WHERE action = 'conversation.started'`);
    expect(log).toEqual([{ actor_user_id: "ali", entity_id: many[0].id, data: { customer: "c001", number: "01", contactId: c, numberId: nAli } }]);
    expect((await q(`SELECT payload FROM automation_job WHERE event = 'conversation.started'`)).map((r) => r.payload.numberId)).toEqual([nAli]);
    // A second number joins the same thread: still one row in the list.
    expect((await startChat(ali, c, nAli2)).created).toBe(true);
    expect((await listConversations(boss)).filter((r) => r.contactId === c)).toHaveLength(1);
  });

  it("only the responsible employee or an admin, on a number they use, with the permission", async () => {
    const c = await person("971509990001"), free = await person("971509990002", null);
    await expect(startChat(sara, c, nSara)).rejects.toThrow(/customer not found/);
    await expect(startChat(ali, c, nSara)).rejects.toThrow(/not assigned/);
    await expect(startChat(ali, free, nAli)).rejects.toThrow();
    await q(`INSERT INTO contact_follower (company_id, contact_id, user_id) VALUES ($1,$2,'sara')`, [CO, c]);
    await expect(startChat(sara, c, nSara)).rejects.toThrow(/not_responsible/);
    expect((await newChatOptions(sara, c)).why).toBe("not_responsible");
    await q(`UPDATE "user" SET permissions = '{"inbox":{"level":"write"},"contacts":{"level":"write"}}' WHERE id = 'ali'`);
    await expect(startChat(ali, c, nAli)).rejects.toThrow(/new_chat_permission/);
    expect(await chatForContact(ali, c)).toBeNull();
    expect((await newChatOptions(ali, c)).why).toBe("new_chat_permission");
    // What the manager opened, they may open too; writing first stays closed to them.
    const made = await startChat(boss, c, nAli);
    expect((await startChat(ali, c, nAli)).id).toBe(made.id);
    await expect(sendInConversation(ali, made.id, { kind: "text", text: "x" })).rejects.toThrow(/new_chat_permission/);
    await expect(startChat({ ...boss, companyId: OTHER_CO }, c, nAli)).rejects.toThrow(/customer not found/);
  });

  it("not for someone who asked not to be contacted, a record with no phone, a group, or a number that is down", async () => {
    await expect(startChat(ali, await person("971509990001", "ali", { dnd: true }), nAli)).rejects.toThrow(/customer_dnd/);
    await expect(startChat(ali, await person("email:a@b.test"), nAli)).rejects.toThrow(/no_phone/);
    await expect(startChat(boss, await person("123@g.us", null, { isGroup: true }), nAli)).rejects.toThrow(/no_phone/);
    await q(`UPDATE whatsapp_number SET status = 'disconnected' WHERE id = $1`, [nAli]);
    const c = await person("971509990003");
    await expect(startChat(ali, c, nAli)).rejects.toThrow(/number_down/);
    expect((await newChatOptions(ali, c)).numbers.find((n) => n.id === nAli)).toMatchObject({ connected: false });
  });
});

describe("protecting a QR number", () => {
  it("so many new people a day on each number, counted over every employee; whoever wrote to us is never held back", async () => {
    await limits({ newChatsPerDay: 2, newChatGapSec: 0 });
    await write(ali, await person("971509990001"), nAli);
    await write(boss, await person("971509990002", null), nAli);
    const third = await person("971509990003");
    expect((await newChatOptions(ali, third)).numbers.find((n) => n.id === nAli)).toMatchObject({ left: 0, cap: 2 });
    await expect(write(ali, third, nAli)).rejects.toThrow("new_chat_cap:2");
    expect((await q(`SELECT count(*)::int n FROM message m JOIN conversation c ON c.id = m.conversation_id WHERE c.contact_id = $1`, [third]))[0].n).toBe(0);
    await write(ali, third, nAli2); // another number has its own count
    await inbound("971509990009", "d-01");
    await q(`UPDATE contact SET owner_user_id = 'ali' WHERE phone = '971509990009'`);
    const known = (await q(`SELECT id FROM contact WHERE phone = '971509990009'`))[0].id;
    expect((await newChatOptions(ali, known)).numbers.find((n) => n.id === nAli)).toMatchObject({ left: null, current: true });
    await write(ali, known, nAli);
    expect(out).toHaveLength(4);
  });
  it("a pause between two new people, also when two are sent in the same second", async () => {
    await limits({ newChatGapSec: 60 });
    const [a, b] = [await person("971509990001"), await person("971509990002")];
    const r = await Promise.allSettled([write(ali, a, nAli), write(ali, b, nAli)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(String((r.find((x) => x.status === "rejected") as PromiseRejectedResult).reason)).toMatch(/new_chat_gap:\d+/);
  });
  it("stops after a few messages nobody answered, and opens again once they answer", async () => {
    await limits({ newChatGapSec: 0, newChatMaxUnanswered: 2 });
    const c = await person("971509990001");
    await write(ali, c, nAli);
    await write(ali, c, nAli);
    await expect(write(ali, c, nAli)).rejects.toThrow("new_chat_unanswered:2");
    await inbound("971509990001", "d-01");
    await write(ali, c, nAli);
    expect(out).toHaveLength(3);
  });
  it("messages from campaigns and automations are not counted on the employee", async () => {
    await limits({ newChatGapSec: 0, newChatMaxUnanswered: 1 });
    const c = await person("971509990001");
    const chat = await startChat(ali, c, nAli);
    await q(`INSERT INTO message (company_id, conversation_id, direction, kind, body, status, origin) SELECT $1,$2,'out','text','x','sent','campaign' FROM generate_series(1,3)`, [CO, chat.id]);
    await write(ali, c, nAli);
    await expect(write(ali, c, nAli)).rejects.toThrow("new_chat_unanswered:1");
  });
  it("messages scheduled for the same minute leave one by one, and not to someone who has opted out since", async () => {
    const at = new Date(Date.now() + 60_000), due = new Date(at.getTime() + 1000);
    const people = [await person("971509990001"), await person("971509990002"), await person("971509990003")];
    for (const c of people) await sendInConversation(ali, (await startChat(ali, c, nAli)).id, { kind: "text", text: "x" }, { fromNumberId: nAli, scheduleAt: at });
    await q(`UPDATE contact SET dnd = true WHERE id = $1`, [people[2]]);
    await limits({ newChatGapSec: 60 });
    expect(await sendDueScheduled(CO, due, app.db)).toBe(1);
    expect((await q(`SELECT status, count(*)::int n FROM message GROUP BY 1 ORDER BY 1`))).toEqual([{ status: "failed", n: 1 }, { status: "scheduled", n: 1 }, { status: "sent", n: 1 }]);
    expect(await sendDueScheduled(CO, new Date(due.getTime() + 59_000), app.db)).toBe(0);
    expect(await sendDueScheduled(CO, new Date(due.getTime() + 61_000), app.db)).toBe(1);
  });
  it("a message that failed is not counted, and trying it again passes the same check", async () => {
    await limits({ newChatsPerDay: 1, newChatGapSec: 0 });
    const [a, b] = [await person("971509990001"), await person("971509990002")];
    broken = true;
    await expect(write(ali, a, nAli)).rejects.toThrow(/offline/);
    broken = false;
    await write(ali, b, nAli);
    const failed = (await q(`SELECT id FROM message WHERE status = 'failed'`))[0].id;
    await expect(resendMessage(ali, failed)).rejects.toThrow("new_chat_cap:1");
  });
});

describe("official WhatsApp", () => {
  it("nothing but an approved template outside the customer's 24 hours", async () => {
    const c = await person("971509990001");
    expect((await newChatOptions(ali, c)).numbers.find((n) => n.id === nOfficial)).toMatchObject({ channel: "whatsapp_meta", needsTemplate: true, left: null });
    const chat = await startChat(ali, c, nOfficial);
    await expect(sendInConversation(ali, chat.id, { kind: "text", text: "x" }, { fromNumberId: nOfficial })).rejects.toThrow("template_needed");
    await q(`INSERT INTO message (company_id, conversation_id, direction, kind, body, status, created_at) VALUES ($1,$2,'in','text','hi','received', now() - interval '25 hours')`, [CO, chat.id]);
    await expect(sendInConversation(ali, chat.id, { kind: "text", text: "x" }, { fromNumberId: nOfficial })).rejects.toThrow("template_needed");
    await q(`UPDATE message SET created_at = now() - interval '23 hours'`);
    expect((await newChatOptions(ali, c)).numbers.find((n) => n.id === nOfficial)).toMatchObject({ needsTemplate: false });
    // Written inside the window for a time outside it: stopped when its time comes.
    const at = new Date(Date.now() + 60_000);
    await sendInConversation(ali, chat.id, { kind: "text", text: "x" }, { fromNumberId: nOfficial, scheduleAt: at });
    await q(`UPDATE message SET created_at = now() - interval '25 hours' WHERE direction = 'in'`);
    expect(await sendDueScheduled(CO, new Date(at.getTime() + 1000), app.db)).toBe(0);
    expect((await q(`SELECT status FROM message WHERE direction = 'out'`))[0].status).toBe("failed");
    expect(out).toEqual([]);
  });
});

it("API: POST /conversations makes it once and sends nothing", async () => {
  const c = await person("971509990001");
  const key = { key: await createApiKey(boss, { name: "k", scopes: ["conversations:write"] }) };
  const call = async (b: object) => { const r = await startApi(new Request("http://x/api/v1/conversations", { method: "POST", headers: { authorization: `Bearer ${key.key}` }, body: JSON.stringify(b) }), { params: Promise.resolve({}) }); return { status: r.status, body: await r.json() }; };
  const one = await call({ contact_id: c, number_id: nSara });
  expect(one.body.data ?? one.body).toMatchObject({ created: true, contact_id: c, number_id: nSara });
  expect((await call({ phone: "+971509990001", number_id: nSara })).body.data ?? {}).toMatchObject({ created: false });
  expect((await call({ contact_id: c, number_id: "nope" })).status).toBe(422);
  expect(out).toEqual([]);
  expect((await owner.db.select().from(s.auditLog).where(eq(s.auditLog.action, "conversation.started"))).length).toBe(1);
});
