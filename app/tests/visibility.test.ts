import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { withActor } from "../src/db/client";
import * as s from "../src/db/schema";

const app = appDb();
const owner = ownerDb();

const admin = { kind: "user", userId: "u-admin", role: "admin", companyId: CO } as const;
const manager = { kind: "user", userId: "u-mgr", role: "manager", companyId: CO } as const;
const ali = { kind: "user", userId: "u-ali", role: "agent", companyId: CO } as const;
const sara = { kind: "user", userId: "u-sara", role: "agent", companyId: CO } as const;
const cs = { kind: "user", userId: "u-cs", role: "agent", companyId: CO } as const;

let aliContact: string, saraContact: string, csContact: string;

beforeEach(async () => {
  await resetData(owner.pool);
  const db = owner.db;
  for (const u of [admin, manager, ali, sara, cs]) {
    await db.insert(s.user).values({ id: u.userId, name: u.userId, email: `${u.userId}@x.test`, role: u.role });
  }
  const [csNumber] = await db
    .insert(s.whatsappNumber)
    .values({ phone: "971500000009", label: "CS", type: "customer_service" })
    .returning();
  await db.insert(s.numberHandler).values({ numberId: csNumber.id, userId: cs.userId });

  [{ id: aliContact }] = await db.insert(s.contact).values({ phone: "971500000001", ownerUserId: ali.userId }).returning();
  [{ id: saraContact }] = await db.insert(s.contact).values({ phone: "971500000002", ownerUserId: sara.userId }).returning();
  [{ id: csContact }] = await db.insert(s.contact).values({ phone: "971500000003", ownerUserId: sara.userId }).returning();
  await db.insert(s.conversation).values({ contactId: csContact, numberId: csNumber.id });
});

afterAll(async () => {
  await app.pool.end();
  await owner.pool.end();
});

const visibleIds = (actor: Parameters<typeof withActor>[0]) =>
  withActor(actor, async (tx) => (await tx.select({ id: s.contact.id }).from(s.contact)).map((r) => r.id).sort(), app.db);

describe("contact visibility", () => {
  it("admins and managers see every contact", async () => {
    expect(await visibleIds(admin)).toHaveLength(3);
    expect(await visibleIds(manager)).toHaveLength(3);
  });

  it("an agent sees only contacts they own", async () => {
    expect(await visibleIds(ali)).toEqual([aliContact]);
    expect(await visibleIds(sara)).toEqual([saraContact, csContact].sort());
  });

  it("a follower sees the contact", async () => {
    await owner.db.insert(s.contactFollower).values({ contactId: saraContact, userId: ali.userId });
    expect(await visibleIds(ali)).toEqual([aliContact, saraContact].sort());
  });

  it("being on a number opens no customer: owned ones stay with their owner, unowned ones wait for a manager", async () => {
    expect(await visibleIds(cs)).toEqual([]);
    await withActor(admin, (tx) => tx.update(s.contact).set({ ownerUserId: null }).where(eq(s.contact.id, csContact)), app.db);
    expect(await visibleIds(cs)).toEqual([]);
    expect(await withActor(cs, (tx) => tx.select().from(s.conversation), app.db)).toHaveLength(0);
  });

  it("assigning a customer's card to an employee makes them the customer's owner (one responsible)", async () => {
    const [t] = await owner.db
      .insert(s.workItemType)
      .values({ key: "complaint", nameAr: "شكوى", nameEn: "Complaint", stages: [{ key: "new" }] })
      .returning();
    const [w] = await owner.db.insert(s.workItem).values({ typeId: t.id, contactId: saraContact, stage: "new", assigneeUserId: sara.userId }).returning();
    await withActor(manager, (tx) => tx.update(s.workItem).set({ assigneeUserId: ali.userId }).where(eq(s.workItem.id, w.id)), app.db);
    expect(await visibleIds(ali)).toEqual([aliContact, saraContact].sort());
    expect(await visibleIds(sara)).toEqual([csContact]);
    // and moving the owner moves the open cards back
    await withActor(manager, (tx) => tx.update(s.contact).set({ ownerUserId: sara.userId }).where(eq(s.contact.id, saraContact)), app.db);
    expect((await owner.db.select().from(s.workItem).where(eq(s.workItem.id, w.id)))[0].assigneeUserId).toBe(sara.userId);
  });

  it("watching a card does not open the customer (strict privacy; watchers who need it are managers)", async () => {
    const [t] = await owner.db.insert(s.workItemType).values({ key: "complaint", nameAr: "شكوى", nameEn: "Complaint", stages: [{ key: "new" }] }).returning();
    const [w] = await owner.db.insert(s.workItem).values({ typeId: t.id, contactId: saraContact, stage: "new", assigneeUserId: sara.userId }).returning();
    await owner.db.insert(s.workItemWatcher).values({ workItemId: w.id, userId: ali.userId });
    expect(await visibleIds(ali)).toEqual([aliContact]);
    expect(await withActor(ali, (tx) => tx.select().from(s.workItem), app.db)).toHaveLength(0);
  });

  it("an employee sees all the cards of the customers they own or follow, and no others", async () => {
    const [t] = await owner.db.insert(s.workItemType).values({ key: "sales2", nameAr: "مبيعات", nameEn: "Sales", stages: [{ key: "new" }] }).returning();
    // a new card on ali's customer takes ali as its responsible, whoever system code named
    const [a1] = await owner.db.insert(s.workItem).values({ typeId: t.id, contactId: aliContact, stage: "new", assigneeUserId: ali.userId }).returning();
    const [a2] = await withActor({ kind: "system", companyId: CO }, (tx) => tx.insert(s.workItem).values({ typeId: t.id, contactId: aliContact, stage: "new", assigneeUserId: sara.userId }).returning(), app.db);
    expect(a2.assigneeUserId).toBe(ali.userId);
    await owner.db.insert(s.workItem).values({ typeId: t.id, contactId: saraContact, stage: "new", assigneeUserId: sara.userId });
    const seen = await withActor(ali, (tx) => tx.select({ id: s.workItem.id }).from(s.workItem), app.db);
    expect(seen.map((r) => r.id).sort()).toEqual([a1.id, a2.id].sort());
    expect(await withActor(admin, (tx) => tx.select().from(s.workItem), app.db)).toHaveLength(3);
  });

  it("no actor settings means no rows", async () => {
    const rows = await app.db.select().from(s.contact);
    expect(rows).toHaveLength(0);
  });

  it("an agent cannot read another agent's messages", async () => {
    const [n] = await owner.db.insert(s.whatsappNumber).values({ phone: "971500000010", label: "S", type: "sales" }).returning();
    const [cv] = await owner.db.insert(s.conversation).values({ contactId: saraContact, numberId: n.id }).returning();
    await owner.db.insert(s.message).values({ conversationId: cv.id, direction: "in", body: "hello" });
    const seen = await withActor(ali, (tx) => tx.select().from(s.message), app.db);
    expect(seen).toHaveLength(0);
    // Sara owns the customer: she sees the whole thread, also on a number she is not on (owner, 2026-12-30).
    expect(await withActor(sara, (tx) => tx.select().from(s.message), app.db)).toHaveLength(1);
    await owner.db.insert(s.numberHandler).values({ numberId: n.id, userId: sara.userId });
    expect(await withActor(sara, (tx) => tx.select().from(s.message), app.db)).toHaveLength(1);
    // A follower sees the customer, but chats only on their own numbers.
    await owner.db.insert(s.contactFollower).values({ contactId: saraContact, userId: ali.userId });
    expect(await visibleIds(ali)).toContain(saraContact);
    expect(await withActor(ali, (tx) => tx.select().from(s.conversation), app.db)).toHaveLength(0);
    // The imported history (archive record) is readable with the customer.
    const [log] = await owner.db.insert(s.whatsappNumber).values({ label: "GHL", type: "sales", status: "archive" }).returning();
    await owner.db.insert(s.conversation).values({ contactId: aliContact, numberId: log.id });
    expect(await withActor(ali, (tx) => tx.select().from(s.conversation), app.db)).toHaveLength(1);
  });
});

describe("ownership changes", () => {
  it("an agent cannot hand their customer to a colleague or clear the owner (managers only)", async () => {
    await expect(
      withActor(ali, (tx) => tx.update(s.contact).set({ ownerUserId: null }).where(eq(s.contact.id, aliContact)), app.db),
    ).rejects.toThrow();
    await expect(
      withActor(ali, (tx) => tx.update(s.contact).set({ ownerUserId: sara.userId }).where(eq(s.contact.id, aliContact)), app.db),
    ).rejects.toThrow();
    expect(await visibleIds(ali)).toEqual([aliContact]);
  });

  it("a manager can reassign a contact", async () => {
    await withActor(manager, (tx) => tx.update(s.contact).set({ ownerUserId: sara.userId }).where(eq(s.contact.id, aliContact)), app.db);
    expect(await visibleIds(ali)).toEqual([]);
  });

  it("an agent cannot update a contact they cannot see", async () => {
    const res = await withActor(
      ali,
      (tx) => tx.update(s.contact).set({ name: "x" }).where(eq(s.contact.id, saraContact)).returning(),
      app.db,
    );
    expect(res).toHaveLength(0);
  });
});
