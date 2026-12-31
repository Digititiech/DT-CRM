import { describe, it, expect, afterAll, beforeEach, beforeAll } from "vitest";
import { eq } from "drizzle-orm";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import * as s from "../src/db/schema";
import { seedDefaults } from "../src/db/seed-defaults";
import { getPool } from "../src/db/client";
import { COMPLAINT_WATCHERS_KEY } from "../src/lib/work/defaults";
import {
  archiveInactive,
  assignOwner,
  assignmentQueue,
  board,
  createContact,
  createWorkItem,
  getContact,
  listContacts,
  moveStage,
  reassignWorkItem,
  setFollowers,
  setStatus,
  updateContact,
} from "../src/lib/work/service";

const app = appDb();
const owner = ownerDb();
const ali = { kind: "user", userId: "ali", role: "agent", companyId: CO } as const;
const sara = { kind: "user", userId: "sara", role: "agent", companyId: CO } as const;
const mgr = { kind: "user", userId: "mgr", role: "manager", companyId: CO } as const;
let aliCustomer: string, orphan: string;

beforeAll(() => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
});

beforeEach(async () => {
  await resetData(owner.pool);
  await seedDefaults(owner.pool, CO, "ghl");
  for (const [id, role] of [["ali", "agent"], ["sara", "agent"], ["mgr", "manager"], ["cmgr", "manager"]] as const)
    await owner.db.insert(s.user).values({ id, name: id, email: `${id}@x.test`, role });
  [{ id: aliCustomer }] = await owner.db.insert(s.contact).values({ phone: "971509990001", name: "أم خالد", ownerUserId: "ali" }).returning();
  [{ id: orphan }] = await owner.db.insert(s.contact).values({ phone: "971509990002", name: "بدون" }).returning();
  await owner.db.insert(s.setting).values({ key: COMPLAINT_WATCHERS_KEY, value: { sales: ["cmgr"] } });
});

afterAll(async () => {
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("database errors", () => {
  it("never show the query or its values; the reason stays for the code", async () => {
    const { withActor, DB_ERROR } = await import("../src/db/client");
    const e = await withActor(ali, (tx) => tx.insert(s.contact).values({ phone: "971509990123", name: "سر" }).returning()).catch((x) => x);
    expect(e.message).toBe(DB_ERROR);
    expect((e.cause as { code: string }).code).toBe("42501");
  });
});

describe("contacts", () => {
  it("an employee adds a customer by hand and becomes the responsible one", async () => {
    const c = await createContact(ali, { phone: "+971 50 999 0009", name: " جديد ", ownerUserId: "sara" });
    expect(c).toMatchObject({ phone: "971509990009", name: "جديد", ownerUserId: "ali", source: "manual" });
    expect((await getContact(ali, c.id))?.contact.id).toBe(c.id);
    expect(await listContacts(sara, "9990009")).toHaveLength(0);
    // "Add customer" in the inbox opens their chat straight away.
    const [n] = await owner.db.insert(s.whatsappNumber).values({ label: "ali", phone: "971500000001", type: "sales", ownerUserId: "ali", status: "connected", deviceId: "d-ali" }).returning();
    const { chatForContact } = await import("../src/lib/inbox/start");
    const chat = await chatForContact(ali, c.id);
    expect((await owner.db.select().from(s.conversation).where(eq(s.conversation.id, chat!)))[0]).toMatchObject({ contactId: c.id, numberId: n.id });
    // A number held by someone else's customer is refused in plain words, not with a database error.
    await expect(createContact(sara, { phone: "971509990009" })).rejects.toThrow("already exists");
    expect((await createContact(mgr, { phone: "971509990010" })).ownerUserId).toBeNull();
  });

  it("search respects visibility", async () => {
    expect((await listContacts(ali, "خالد")).map((c) => c.id)).toEqual([aliCustomer]);
    expect(await listContacts(sara, "خالد")).toHaveLength(0);
    expect((await listContacts(ali, "9990001")).map((c) => c.id)).toEqual([aliCustomer]);
  });

  it("assignment queue lists unowned customers; assigning notifies the new owner", async () => {
    expect((await assignmentQueue(mgr)).map((c) => c.id)).toEqual([orphan]);
    await expect(assignmentQueue(ali)).rejects.toThrow();
    await assignOwner(mgr, orphan, "sara");
    expect(await assignmentQueue(mgr)).toHaveLength(0);
    const n = await owner.db.select().from(s.notification).where(eq(s.notification.userId, "sara"));
    expect(n[0].kind).toBe("contact_assigned");
    await expect(assignOwner(ali, aliCustomer, "sara")).rejects.toThrow();
  });

  it("the owner can set followers, others cannot", async () => {
    await setFollowers(ali, aliCustomer, ["sara"]);
    expect((await getContact(sara, aliCustomer))?.followers).toEqual(["sara"]);
    await expect(setFollowers(sara, aliCustomer, [])).rejects.toThrow();
  });

  it("merges custom fields", async () => {
    await updateContact(ali, aliCustomer, { custom: { profession: "maid" } });
    await updateContact(ali, aliCustomer, { custom: { worker_name: "Siti" } });
    expect((await getContact(ali, aliCustomer))?.contact.custom).toEqual({ profession: "maid", worker_name: "Siti" });
  });
});

describe("work items", () => {
  it("a complaint goes to the customer's owner with category managers watching", async () => {
    const item = await createWorkItem(mgr, {
      typeKey: "complaint",
      contactId: aliCustomer,
      data: { complaint_type: "أسلوب موظف", category: "sales" },
    });
    expect(item.assigneeUserId).toBe("ali");
    expect(item.stage).toBe("new");
    const w = await owner.db.select().from(s.workItemWatcher).where(eq(s.workItemWatcher.workItemId, item.id));
    expect(w.map((x) => x.userId)).toEqual(["cmgr"]);
    // admins/managers can reassign it to anyone
    await reassignWorkItem(mgr, item.id, "sara");
    const { items } = await board(sara, "complaint");
    expect(items.map((i) => i.id)).toEqual([item.id]);
  });

  it("validates required fields and option values", async () => {
    await expect(createWorkItem(ali, { typeKey: "complaint", contactId: aliCustomer, data: { category: "sales" } })).rejects.toThrow("required");
    await expect(createWorkItem(ali, { typeKey: "sales_request", contactId: aliCustomer, data: { profession: "pilot" } })).rejects.toThrow("invalid");
  });

  it("an agent cannot create items on customers they cannot see", async () => {
    await expect(createWorkItem(sara, { typeKey: "sales_request", contactId: aliCustomer })).rejects.toThrow();
  });

  it("moves stages and enforces lost/abandoned reasons", async () => {
    const item = await createWorkItem(ali, { typeKey: "sales_request", contactId: aliCustomer, data: { profession: "maid", interest_level: "high" } });
    await moveStage(ali, item.id, "my_orders");
    await expect(moveStage(ali, item.id, "nowhere")).rejects.toThrow();
    await expect(setStatus(ali, item.id, "lost")).rejects.toThrow("reason");
    await expect(setStatus(ali, item.id, "abandoned", "سبب آخر")).rejects.toThrow();
    await expect(setStatus(ali, item.id, "abandoned", "أخرى — ")).rejects.toThrow();
    await setStatus(ali, item.id, "abandoned", "أخرى — العميل مسافر");
    await setStatus(ali, item.id, "open");
    await setStatus(ali, item.id, "abandoned", "انتظار اختيار العمالة");
    const { items } = await board(ali, "sales_request");
    expect(items).toHaveLength(0); // closed items leave the open board
    const all = await board(ali, "sales_request", { status: "all" });
    expect(all.items[0]).toMatchObject({ stage: "my_orders", status: "abandoned" });
  });

  it("bulk: assign, move, close with a reason, archive, export by filters and dates", async () => {
    const { bulkCards, exportCards } = await import("../src/lib/work/bulk");
    const { boardWhere } = await import("../src/lib/work/board");
    const boss = { kind: "user", userId: "mgr", role: "admin", companyId: CO } as const;
    const a1 = await createWorkItem(ali, { typeKey: "sales_request", contactId: aliCustomer });
    const a2 = await createWorkItem(ali, { typeKey: "sales_request", contactId: aliCustomer });
    await owner.pool.query(`update work_item set created_at = '2026-01-10T08:00:00Z' where id = $1`, [a2.id]);
    expect(await bulkCards(boss, [a1.id, a2.id], { kind: "assign", userId: "ali" })).toMatchObject({ done: 2, failed: 0 });
    expect(await bulkCards(boss, [a1.id, a2.id], { kind: "stage", stage: "my_orders" })).toMatchObject({ done: 2 });
    expect((await bulkCards(boss, [a1.id], { kind: "status", status: "abandoned", reason: "x" })).failed).toBe(1);
    expect(await bulkCards(boss, [a1.id], { kind: "status", status: "abandoned", reason: "أخرى — مسافر" })).toMatchObject({ done: 1 });
    const jan = (await exportCards(boss, "sales_request", null, (tid) => boardWhere(boss, tid, { typeKey: "sales_request", status: "all", from: "2026-01-01", to: "2026-01-31" }))).rows;
    expect(jan.map((r) => r.ref)).toEqual([a2.ref]);
    const closed = (await exportCards(boss, "sales_request", null, (tid) => boardWhere(boss, tid, { typeKey: "sales_request", status: "abandoned" }))).rows;
    expect(closed.map((r) => r.ref)).toEqual([a1.ref]);
    expect(await bulkCards(boss, [a1.id, a2.id], { kind: "archive" })).toMatchObject({ done: 2 });
    expect((await bulkCards(ali, [a2.id], { kind: "delete", word: "حذف" })).failed).toBe(1);
  });

  it("bulk by filter: all matching cards at once, with the workflow's close rules", async () => {
    const { bulkCardsByFilter } = await import("../src/lib/work/bulk");
    const boss = { kind: "user", userId: "mgr", role: "admin", companyId: CO } as const;
    for (let i = 0; i < 3; i++) await createWorkItem(ali, { typeKey: "general_inquiry", contactId: aliCustomer });
    const q = { typeKey: "general_inquiry" } as const;
    expect(await bulkCardsByFilter(boss, q, { kind: "assign", userId: "sara" })).toMatchObject({ done: 3 });
    expect(await bulkCardsByFilter(boss, { ...q, assignee: "sara" }, { kind: "archive" })).toMatchObject({ done: 3 });
    expect(await bulkCardsByFilter(boss, { ...q, archived: true }, { kind: "unarchive" })).toMatchObject({ done: 3 });
    await expect(bulkCardsByFilter(ali, q, { kind: "assign", userId: "ali" })).rejects.toThrow(/managers/);
    await expect(bulkCardsByFilter(boss, q, { kind: "delete", word: "حذف" })).resolves.toMatchObject({ done: 3 });
  });

  it("archives inactive items and keeps them on the customer", async () => {
    const item = await createWorkItem(ali, { typeKey: "general_inquiry", contactId: aliCustomer });
    await owner.pool.query(`update work_item set last_activity_at = now() - interval '120 days' where id = $1`, [item.id]);
    expect(await archiveInactive({ kind: "system", companyId: CO }, 90)).toBe(1);
    expect((await board(ali, "general_inquiry")).items).toHaveLength(0);
    expect((await getContact(ali, aliCustomer))?.items[0].archivedAt).not.toBeNull();
  });
});
