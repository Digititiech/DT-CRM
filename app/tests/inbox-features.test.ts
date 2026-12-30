import { describe, it, expect, afterAll, beforeEach, beforeAll } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import * as s from "../src/db/schema";
import type { MessagingProvider, SendOptions } from "../src/lib/messaging/types";
import { setMessagingForTests } from "../src/lib/messaging";
import {
  cancelScheduled,
  claimConversation,
  forwardMessage,
  listConversations,
  sendDueScheduled,
  sendInConversation,
  toggleStar,
  transferConversation,
} from "../src/lib/inbox/service";
import { resendMessage } from "../src/lib/inbox/service";
import { getPool, withActor } from "../src/db/client";

const app = appDb();
const owner = ownerDb();
const sent: { to: string; text?: string; opts?: SendOptions; kind?: string }[] = [];
const fake: MessagingProvider = {
  createDevice: async () => {},
  deleteDevice: async () => {},
  getLoginQr: async () => ({ qrImage: Buffer.from(""), validForSeconds: 30 }),
  getStatus: async () => ({ connected: true, loggedIn: true }),
  logout: async () => {},
  sendText: async (_d, to, text, opts) => {
    sent.push({ to, text, opts });
    return { externalId: `ext-${sent.length}` };
  },
  sendMedia: async (_d, to, media) => {
    sent.push({ to, kind: media.kind });
    return { externalId: `ext-${sent.length}` };
  },
  fetchMedia: async () => ({ data: Buffer.from(""), mime: "image/jpeg" }),
  listChats: async () => ({ chats: [], total: 0 }),
  listDevices: async () => [],
  listChatMessages: async () => ({ messages: [], total: 0 }),
};

const ali = { kind: "user", userId: "ali", role: "agent", companyId: CO } as const;
const sara = { kind: "user", userId: "sara", role: "agent", companyId: CO } as const;
let aliConv: string, teamConv: string, aliContact: string, teamContact: string, inbound: string;

beforeAll(() => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  process.env.FILES_DIR = mkdtempSync(path.join(tmpdir(), "dtcrm-files-"));
  setMessagingForTests(fake);
});

beforeEach(async () => {
  sent.length = 0;
  await resetData(owner.pool);
  const db = owner.db;
  for (const id of ["ali", "sara", "boss"]) await db.insert(s.user).values({ id, name: id, email: `${id}@x.test` });
  const [sales] = await db.insert(s.whatsappNumber).values({ phone: "971500000001", label: "Sales", type: "sales", ownerUserId: "ali", deviceId: "d1" }).returning();
  const [cs] = await db.insert(s.whatsappNumber).values({ phone: "971500000002", label: "CS", type: "customer_service", deviceId: "d2" }).returning();
  // ali and sara both answer the CS number (team inbox)
  await db.insert(s.numberHandler).values([{ numberId: cs.id, userId: "ali" }, { numberId: cs.id, userId: "sara" }]);
  [{ id: aliContact }] = await db.insert(s.contact).values({ phone: "971509990001", name: "A", ownerUserId: "ali" }).returning();
  // ali's customer who wrote to the shared CS number (ali works on it too)
  [{ id: teamContact }] = await db.insert(s.contact).values({ phone: "971509990002", name: "New", ownerUserId: "ali" }).returning();
  [{ id: aliConv }] = await db.insert(s.conversation).values({ contactId: aliContact, numberId: sales.id, lastMessageAt: new Date() }).returning();
  [{ id: teamConv }] = await db.insert(s.conversation).values({ contactId: teamContact, numberId: cs.id, lastMessageAt: new Date(), unreadCount: 2 }).returning();
  [{ id: inbound }] = await db.insert(s.message).values({ conversationId: aliConv, direction: "in", body: "hello", externalId: "wa-1" }).returning();
});

afterAll(async () => {
  setMessagingForTests(null);
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("inbox features", () => {
  it("a reply quotes the original WhatsApp message", async () => {
    await sendInConversation(ali, aliConv, { kind: "text", text: "hi back" }, { replyToId: inbound });
    expect(sent[0]).toMatchObject({ text: "hi back", opts: { replyToExternalId: "wa-1" } });
    const [m] = await owner.db.select().from(s.message).where(eq(s.message.body, "hi back"));
    expect(m.replyToId).toBe(inbound);
  });

  it("cannot reply to a message from another conversation", async () => {
    await expect(sendInConversation(ali, teamConv, { kind: "text", text: "x" }, { replyToId: inbound })).rejects.toThrow("reply target not found");
  });

  it("forwards a message with the forwarded flag", async () => {
    await forwardMessage(ali, inbound, teamConv);
    expect(sent[0]).toMatchObject({ to: "971509990002", text: "hello", opts: { forwarded: true } });
  });

  it("schedules a message, the worker sends it when due, and it can be cancelled before", async () => {
    const later = new Date(Date.now() + 60_000);
    const m = await sendInConversation(ali, aliConv, { kind: "text", text: "later" }, { scheduleAt: later });
    expect(m.status).toBe("scheduled");
    expect(sent).toHaveLength(0);
    expect(await sendDueScheduled(CO, new Date(), app.db)).toBe(0);
    expect(await sendDueScheduled(CO, new Date(later.getTime() + 1000), app.db)).toBe(1);
    expect(sent[0].text).toBe("later");
    const [row] = await owner.db.select().from(s.message).where(eq(s.message.id, m.id));
    expect(row.status).toBe("sent");

    const m2 = await sendInConversation(ali, aliConv, { kind: "text", text: "never" }, { scheduleAt: later });
    await expect(cancelScheduled(sara, m2.id)).rejects.toThrow();
    await cancelScheduled(ali, m2.id);
    expect(await owner.db.select().from(s.message).where(eq(s.message.id, m2.id))).toHaveLength(0);
    // automatic waiting messages: the chat's employee cancels them, all at once
    await owner.db.insert(s.message).values([1, 2].map((i) => ({ companyId: CO, conversationId: aliConv, direction: "out" as const, kind: "text", body: `auto ${i}`, status: "scheduled" as const, scheduledAt: later, origin: "automation" })));
    expect(await cancelScheduled(ali, { conversationId: aliConv })).toBe(2);
    expect(await owner.db.select().from(s.message).where(eq(s.message.status, "scheduled"))).toHaveLength(0);
    await expect(sendInConversation(ali, aliConv, { kind: "text", text: "past" }, { scheduleAt: new Date(Date.now() - 1000) })).rejects.toThrow();
  });

  it("an @mention in a note notifies the colleague", async () => {
    await sendInConversation(ali, teamConv, { kind: "note", text: "@sara please check" }, { mentions: ["sara", "nobody"] });
    expect(sent).toHaveLength(0);
    const n = await owner.db.select().from(s.notification).where(eq(s.notification.userId, "sara"));
    expect(n[0]).toMatchObject({ kind: "mention", link: `/inbox/${teamConv}` });
    const [msg] = await owner.db.select().from(s.message).where(eq(s.message.kind, "note"));
    expect(msg.mentions).toEqual(["sara"]);
  });

  it("stars are per user", async () => {
    expect(await toggleStar(ali, aliConv)).toBe(true);
    expect((await listConversations(ali, "starred")).map((c) => c.id)).toEqual([aliConv]);
    expect(await listConversations(sara, "starred")).toEqual([]);
    expect(await toggleStar(ali, aliConv)).toBe(false);
  });

  it("unowned customers wait for a manager: employees never see them; only managers hand customers over", async () => {
    const boss = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
    const cs = (await owner.db.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.label, "CS")))[0];
    const [nc] = await owner.db.insert(s.contact).values({ phone: "971509990003", name: "Unowned" }).returning();
    const [conv] = await owner.db.insert(s.conversation).values({ contactId: nc.id, numberId: cs.id, lastMessageAt: new Date() }).returning();
    expect(await listConversations(sara, "unassigned")).toEqual([]);
    await expect(claimConversation(sara, conv.id)).rejects.toThrow("not found");
    expect((await listConversations(boss, "unassigned")).map((c) => c.id)).toEqual([conv.id]);
    await expect(transferConversation(sara, conv.id, "ali")).rejects.toThrow("only managers");
    await transferConversation(boss, conv.id, "sara");
    expect((await owner.db.select().from(s.contact).where(eq(s.contact.id, nc.id)))[0].ownerUserId).toBe("sara");
    expect((await owner.db.select().from(s.notification).where(eq(s.notification.userId, "sara")))[0].kind).toBe("transfer");
    // now sara (responsible, and on the CS number) sees that chat; ali (on the number, not responsible) does not
    expect((await listConversations(sara, "all")).map((c) => c.id)).toEqual([conv.id]);
    expect((await listConversations(ali, "all")).map((c) => c.id)).not.toContain(conv.id);
  });

  it("an employee cannot take a customer owned by someone else", async () => {
    await expect(
      withActor(sara, (tx) => tx.update(s.contact).set({ ownerUserId: "sara" }).where(eq(s.contact.id, aliContact)).returning(), app.db),
    ).resolves.toEqual([]); // not visible to sara at all
    await expect(transferConversation(sara, aliConv, "sara")).rejects.toThrow("only managers");
  });

  it("customer-service staff (all_chats) see and answer every chat on their numbers, and only there", async () => {
    const saraCs = { kind: "user", userId: "sara", role: "agent", companyId: CO, allChats: true } as const;
    expect((await listConversations(sara, "all")).map((c) => c.id)).not.toContain(teamConv);
    const seen = (await listConversations(saraCs, "all")).map((c) => c.id);
    expect(seen).toContain(teamConv); // ali's customer, written on the CS number sara works on
    expect(seen).not.toContain(aliConv); // ali's sales number: not hers
    await sendInConversation(saraCs, teamConv, { kind: "text", text: "أهلاً" });
    expect(sent.at(-1)).toMatchObject({ text: "أهلاً" });
  });

  it("deletes part of a chat; only our recent sent messages are deleted on WhatsApp too", async () => {
    const revoked: string[] = [];
    (fake as { revokeMessage?: (d: string, p: string, id: string) => Promise<void> }).revokeMessage = async (_d, _p, id) => void revoked.push(id);
    await owner.db.update(s.whatsappNumber).set({ status: "connected" });
    const mine = await sendInConversation(ali, aliConv, { kind: "text", text: "oops" });
    const [old] = await owner.db.insert(s.message).values({ conversationId: aliConv, direction: "out", body: "old", externalId: "wa-old", status: "sent", createdAt: new Date(Date.now() - 3 * 86400_000) }).returning();
    const { deleteMessages } = await import("../src/lib/inbox/service");
    const r = await deleteMessages(ali, aliConv, [mine.id, old.id, inbound], { forEveryone: true });
    expect(r).toMatchObject({ deleted: 3, revoked: 1, notRevoked: 1 });
    expect(revoked).toHaveLength(1);
    expect((await owner.db.select().from(s.message).where(eq(s.message.conversationId, aliConv)))).toHaveLength(0);
    await expect(deleteMessages(sara, aliConv, [mine.id])).rejects.toThrow(/not found/);
  });

  it("unread filter", async () => {
    expect((await listConversations(ali, "unread")).map((c) => c.id)).toEqual([teamConv]);
  });
});

describe("a file sent from the outbox", () => {
  const file = { kind: "video", data: Buffer.from("film"), filename: "a.mp4", mime: "video/mp4", caption: "الفيديو" } as const;
  const id = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
  const rows = async () => (await owner.pool.query(`SELECT id, status, body FROM message WHERE direction = 'out'`)).rows;

  it("is one message however often the browser offers it", async () => {
    await sendInConversation(ali, aliConv, file, { id });
    await sendInConversation(ali, aliConv, file, { id });
    expect(sent).toHaveLength(1);
    expect(await rows()).toEqual([{ id, status: "sent", body: "الفيديو" }]);
    // Both at the same moment: still one.
    const other = "7c9e6679-7425-40de-944b-e07fc1f90ae8";
    await Promise.all([sendInConversation(ali, aliConv, file, { id: other }), sendInConversation(ali, aliConv, file, { id: other })]);
    expect(sent).toHaveLength(2);
    expect(await rows()).toHaveLength(2);
  });
  it("that did not go stays in the chat and goes with one press, once", async () => {
    setMessagingForTests({ ...fake, sendMedia: async () => { throw new Error("offline"); } });
    await expect(sendInConversation(ali, aliConv, file, { id })).rejects.toMatchObject({ message: "offline", stored: true });
    expect((await rows())[0].status).toBe("failed");
    setMessagingForTests(fake);
    await expect(resendMessage(sara, id)).rejects.toThrow("message not found");
    const two = await Promise.allSettled([resendMessage(ali, id), resendMessage(ali, id)]);
    expect(two.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(sent).toHaveLength(1);
    expect((await rows())[0].status).toBe("sent");
  });
  it("two first messages on a number at the same moment both go", async () => {
    const boss = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
    const [{ id: cs }] = (await owner.pool.query(`SELECT id FROM whatsapp_number WHERE label = 'CS'`)).rows as { id: string }[];
    await Promise.all(["a", "b", "c"].map((text) => sendInConversation(boss, aliConv, { kind: "text", text }, { fromNumberId: cs })));
    expect(sent).toHaveLength(3);
  });
  it("cannot take the id of someone else's message", async () => {
    await sendInConversation(ali, aliConv, file, { id });
    const boss = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
    await expect(sendInConversation(boss, teamConv, file, { id })).rejects.toThrow("message id taken");
    expect(sent).toHaveLength(1);
  });
});
