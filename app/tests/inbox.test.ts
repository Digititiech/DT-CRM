import { describe, it, expect, afterAll, beforeEach, beforeAll } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import * as s from "../src/db/schema";
import type { MessagingProvider } from "../src/lib/messaging/types";
import { setMessagingForTests } from "../src/lib/messaging";
import { getThread, listConversations, sendInConversation } from "../src/lib/inbox/service";
import { openedThread } from "../src/lib/inbox/reads";
import { getPool } from "../src/db/client";

const app = appDb();
const owner = ownerDb();
const sent: { device: string; to: string; text?: string; kind?: string }[] = [];
let failNext = false;

const fake: MessagingProvider = {
  createDevice: async () => {},
  deleteDevice: async () => {},
  getLoginQr: async () => ({ qrImage: Buffer.from(""), validForSeconds: 30 }),
  getStatus: async () => ({ connected: true, loggedIn: true }),
  logout: async () => {},
  sendText: async (device, to, text) => {
    if (failNext) throw new Error("provider down");
    sent.push({ device, to, text });
    return { externalId: `ext-${sent.length}` };
  },
  sendMedia: async (device, to, media) => {
    sent.push({ device, to, kind: media.kind });
    return { externalId: `ext-${sent.length}` };
  },
  fetchMedia: async () => ({ data: Buffer.from(""), mime: "image/jpeg" }),
  listChats: async () => ({ chats: [], total: 0 }),
  listDevices: async () => [],
  listChatMessages: async () => ({ messages: [], total: 0 }),
};

const ali = { kind: "user", userId: "ali", role: "agent", companyId: CO } as const;
const sara = { kind: "user", userId: "sara", role: "agent", companyId: CO } as const;
let aliConv: string, saraConv: string;

beforeAll(() => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  process.env.FILES_DIR = mkdtempSync(path.join(tmpdir(), "dtcrm-files-"));
  setMessagingForTests(fake);
});

beforeEach(async () => {
  sent.length = 0;
  failNext = false;
  await resetData(owner.pool);
  const db = owner.db;
  for (const id of ["ali", "sara"]) await db.insert(s.user).values({ id, name: id, email: `${id}@x.test` });
  const [n] = await db.insert(s.whatsappNumber).values({ phone: "971500000001", label: "علي", type: "sales", ownerUserId: "ali", deviceId: "d-ali" }).returning();
  const [c1] = await db.insert(s.contact).values({ phone: "971509990001", name: "أ", ownerUserId: "ali" }).returning();
  const [c2] = await db.insert(s.contact).values({ phone: "971509990002", name: "ب", ownerUserId: "sara" }).returning();
  [{ id: aliConv }] = await db.insert(s.conversation).values({ contactId: c1.id, numberId: n.id, lastMessageAt: new Date(), unreadCount: 3 }).returning();
  [{ id: saraConv }] = await db.insert(s.conversation).values({ contactId: c2.id, numberId: n.id, lastMessageAt: new Date() }).returning();
});

afterAll(async () => {
  setMessagingForTests(null);
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("inbox", () => {
  it("lists only visible conversations", async () => {
    const list = await listConversations(ali);
    expect(list.map((c) => c.id)).toEqual([aliConv]);
  });

  it("loading a thread changes nothing; the responsible opening it clears unread", async () => {
    const t = await getThread(ali, aliConv);
    expect(t?.conv.contactName).toBe("أ");
    expect((await listConversations(ali))[0].unread).toBe(3);
    await openedThread(ali, aliConv);
    expect((await listConversations(ali))[0].unread).toBe(0);
  });

  it("cannot open someone else's thread", async () => {
    expect(await getThread(ali, saraConv)).toBeNull();
  });

  it("sends text through the number's device and records it", async () => {
    const m = await sendInConversation(ali, aliConv, { kind: "text", text: "أهلاً" });
    expect(sent).toEqual([{ device: "d-ali", to: "971509990001", text: "أهلاً" }]);
    expect(m.status).toBe("sent");
    const t = await getThread(ali, aliConv);
    expect(t?.messages.at(-1)).toMatchObject({ direction: "out", body: "أهلاً", status: "sent", externalId: "ext-1", sentByUserId: "ali" });
  });

  it("refuses to send in a conversation the agent cannot see", async () => {
    await expect(sendInConversation(ali, saraConv, { kind: "text", text: "x" })).rejects.toThrow();
    expect(sent).toHaveLength(0);
    void sara;
  });

  it("keeps internal notes off WhatsApp", async () => {
    const m = await sendInConversation(ali, aliConv, { kind: "note", text: "ملاحظة داخلية" });
    expect(m.status).toBe("note");
    expect(sent).toHaveLength(0);
  });

  it("marks the message failed when the provider fails", async () => {
    failNext = true;
    await expect(sendInConversation(ali, aliConv, { kind: "text", text: "x" })).rejects.toThrow("provider down");
    const t = await getThread(ali, aliConv);
    expect(t?.messages.at(-1)?.status).toBe("failed");
  });

  it("stores and sends media", async () => {
    await sendInConversation(ali, aliConv, { kind: "image", data: Buffer.from("img"), filename: "a.jpg", mime: "image/jpeg", caption: "صورة" });
    expect(sent[0]).toMatchObject({ kind: "image" });
    const t = await getThread(ali, aliConv);
    expect(t?.messages.at(-1)?.mediaPath).toMatch(/^file:/);
  });
});
