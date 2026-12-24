import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { withActor, withSystem } from "../src/db/client";
import { ingestEvent, DEFAULT_ASSIGNEE_KEY } from "../src/lib/inbox/ingest";
import { ROUTING_BY_NUMBER_KEY, ROUTING_FOLLOW_KEY } from "../src/lib/settings/keys";
import type { InboundEvent } from "../src/lib/messaging/types";
import * as s from "../src/db/schema";

const app = appDb();
const owner = ownerDb();
let salesAli: string, salesSara: string, csNumber: string;

const msg = (over: Partial<Extract<InboundEvent, { type: "message" }>> = {}): InboundEvent => ({
  type: "message",
  deviceId: null,
  devicePhone: "971500000001",
  externalId: `m-${Math.random()}`,
  contactPhone: "971509990001",
  contactName: "عميل",
  fromMe: false,
  at: new Date("2026-12-24T10:00:00Z"),
  body: "مرحبا",
  media: null,
  ...over,
});
const ingest = (ev: InboundEvent) => withSystem(CO, (tx) => ingestEvent(tx, ev), app.db);

beforeEach(async () => {
  await resetData(owner.pool);
  const db = owner.db;
  for (const [id, role] of [["ali", "agent"], ["sara", "agent"], ["cs", "agent"], ["boss", "admin"]] as const) {
    await db.insert(s.user).values({ id, name: id, email: `${id}@x.test`, role });
  }
  [{ id: salesAli }] = await db.insert(s.whatsappNumber).values({ phone: "971500000001", label: "علي", type: "sales", ownerUserId: "ali", deviceId: "d-ali" }).returning();
  [{ id: salesSara }] = await db.insert(s.whatsappNumber).values({ phone: "971500000002", label: "سارة", type: "sales", ownerUserId: "sara" }).returning();
  [{ id: csNumber }] = await db.insert(s.whatsappNumber).values({ phone: "971500000009", label: "خدمة العملاء", type: "customer_service" }).returning();
  await db.insert(s.numberHandler).values({ numberId: csNumber, userId: "cs" });
  await db.insert(s.setting).values({ key: DEFAULT_ASSIGNEE_KEY, value: "sara" });
});

afterAll(async () => {
  await app.pool.end();
  await owner.pool.end();
});

const contactBy = async (phone: string) => (await owner.db.select().from(s.contact).where(eq(s.contact.phone, phone)))[0];

describe("routing", () => {
  it("rule 1: a new customer on a sales number belongs to that number's owner", async () => {
    const r = await ingest(msg({ deviceId: "d-ali", devicePhone: null }));
    expect(r).toMatchObject({ kind: "message", isNewContact: true });
    expect((await contactBy("971509990001")).ownerUserId).toBe("ali");
    const n = await owner.db.select().from(s.notification).where(eq(s.notification.userId, "ali"));
    expect(n.map((x) => x.kind)).toContain("contact_assigned");
  });

  it("rule 2: a new customer on the customer-service number goes to the default assignee", async () => {
    await ingest(msg({ devicePhone: "971500000009" }));
    expect((await contactBy("971509990001")).ownerUserId).toBe("sara");
  });

  it("rule 3: an owned customer on another number gets that number's people as followers and alerts the owner", async () => {
    await ingest(msg()); // owned by ali via his number
    await ingest(msg({ devicePhone: "971500000009" }));
    const c = await contactBy("971509990001");
    expect(c.ownerUserId).toBe("ali");
    const f = await owner.db.select().from(s.contactFollower).where(eq(s.contactFollower.contactId, c.id));
    expect(f.map((x) => x.userId)).toEqual(["cs"]);
    const n = await owner.db.select().from(s.notification).where(eq(s.notification.userId, "ali"));
    expect(n.map((x) => x.kind)).toContain("customer_on_other_number");
    // the CS agent can now see the contact
    const seen = await withActor({ kind: "user", userId: "cs", role: "agent", companyId: CO }, (tx) => tx.select().from(s.contact), app.db);
    expect(seen.map((x) => x.id)).toEqual([c.id]);
  });

  it("routing switches: off sends sales-number customers to the default assignee and adds no followers", async () => {
    await owner.db.insert(s.setting).values([{ key: ROUTING_BY_NUMBER_KEY, value: false }, { key: ROUTING_FOLLOW_KEY, value: false }]);
    await ingest(msg());
    const c = await contactBy("971509990001");
    expect(c.ownerUserId).toBe("sara");
    await ingest(msg({ devicePhone: "971500000009" }));
    expect(await owner.db.select().from(s.contactFollower).where(eq(s.contactFollower.contactId, c.id))).toHaveLength(0);
    const n = await owner.db.select().from(s.notification).where(eq(s.notification.userId, "sara"));
    expect(n.map((x) => x.kind)).not.toContain("customer_on_other_number");
  });

  it("keeps one conversation per contact and number, and counts unread", async () => {
    await ingest(msg());
    const r = await ingest(msg());
    const conv = (await owner.db.select().from(s.conversation).where(eq(s.conversation.id, (r as { conversationId: string }).conversationId)))[0];
    expect(conv.unreadCount).toBe(2);
    expect(await owner.db.select().from(s.conversation)).toHaveLength(1);
  });

  it("is idempotent on the WhatsApp message id", async () => {
    await ingest(msg({ externalId: "same" }));
    const r = await ingest(msg({ externalId: "same" }));
    expect(r).toMatchObject({ duplicate: true });
    expect(await owner.db.select().from(s.message)).toHaveLength(1);
  });

  it("stores messages sent from the phone as outgoing without unread", async () => {
    await ingest(msg({ fromMe: true, contactName: null }));
    const [m] = await owner.db.select().from(s.message);
    expect(m.direction).toBe("out");
    const [conv] = await owner.db.select().from(s.conversation);
    expect(conv.unreadCount).toBe(0);
  });

  it("ignores events for unknown numbers", async () => {
    expect(await ingest(msg({ devicePhone: "971000000000" }))).toMatchObject({ kind: "ignored" });
  });
});

describe("acks and disconnects", () => {
  it("updates outgoing message status on ack", async () => {
    await ingest(msg({ fromMe: true, externalId: "out-1" }));
    const r = await ingest({ type: "ack", deviceId: null, devicePhone: "971500000001", externalIds: ["out-1"], status: "read" });
    expect(r).toEqual({ kind: "ack", updated: 1 });
    const [m] = await owner.db.select().from(s.message);
    expect(m.status).toBe("read");
  });

  it("marks a logged-out number and alerts admins", async () => {
    await ingest({ type: "logged_out", deviceId: "d-ali", devicePhone: null, reason: "logged out" });
    const [n] = await owner.db.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.id, salesAli));
    expect(n.status).toBe("logged_out");
    const alerts = await owner.db.select().from(s.notification).where(eq(s.notification.userId, "boss"));
    expect(alerts.map((a) => a.kind)).toEqual(["number_disconnected"]);
    void salesSara;
  });
});
