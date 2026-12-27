import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { ownerDb, resetData, CO, appDb } from "./helpers";
import * as s from "../src/db/schema";
import type { MessagingProvider } from "../src/lib/messaging/types";
import { setMessagingForTests } from "../src/lib/messaging";
import { listConversations, sendDueScheduled } from "../src/lib/inbox/service";
import { getPool } from "../src/db/client";

const app = appDb();
const owner = ownerDb();
const fake = { sendText: async () => ({ externalId: "x" }), sendMedia: async () => ({ externalId: "y" }) } as unknown as MessagingProvider;
const admin = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  setMessagingForTests(fake);
  await resetData(owner.pool);
  await owner.db.insert(s.user).values({ id: "boss", name: "boss", email: "b@x.test", role: "admin" });
});
afterAll(async () => {
  setMessagingForTests(null);
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("inbox order", () => {
  it("campaign and automatic sends do not push a customer's new reply down the list", async () => {
    const [n] = await owner.db.insert(s.whatsappNumber).values({ phone: "971500000001", label: "P", type: "promotion", deviceId: "d1", status: "connected" }).returning();
    const [a, b] = await owner.db.insert(s.contact).values([{ phone: "971500000011", name: "replied" }, { phone: "971500000012", name: "campaign" }]).returning();
    const t0 = new Date(Date.now() - 60_000);
    const [ca] = await owner.db.insert(s.conversation).values({ contactId: a.id, numberId: n.id, lastMessageAt: t0 }).returning();
    const [cb] = await owner.db.insert(s.conversation).values({ contactId: b.id, numberId: n.id, lastMessageAt: null }).returning();
    await owner.db.insert(s.message).values({ conversationId: cb.id, direction: "out", kind: "text", body: "عرض", status: "scheduled", scheduledAt: new Date(Date.now() - 1000), origin: "campaign" });
    await sendDueScheduled(CO, new Date(), app.db);
    const list = await listConversations(admin, "all");
    expect(list.map((c) => c.id)).toEqual([ca.id, cb.id]);
    expect((await owner.db.select().from(s.message)).map((m) => m.status)).toEqual(["sent"]);
  });
});
