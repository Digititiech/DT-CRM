import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { appDb, ownerDb, resetData, CO, OTHER_CO } from "./helpers";
import * as s from "../src/db/schema";
import { withActor, withSystem } from "../src/db/client";
import { companyOfNumber } from "../src/lib/tenancy";
import { ingestEvent } from "../src/lib/inbox/ingest";
import { createCompany, deleteEmptyCompany, setCompanyFeatures, setUserPermissions, switchCompany } from "../src/lib/platform/companies";
import { loadSessionUser, actorOf } from "../src/lib/session";

const app = appDb();
const owner = ownerDb();
const adminA = { kind: "user", userId: "a-admin", role: "admin", companyId: CO } as const;
const adminB = { kind: "user", userId: "b-admin", role: "admin", companyId: OTHER_CO } as const;
const agentA = { kind: "user", userId: "a-agent", role: "agent", companyId: CO } as const;
const platformAdmin = { id: "p-admin", platformRole: "admin" as const };

beforeEach(async () => {
  await resetData(owner.pool);
  await owner.db.insert(s.user).values([
    { id: "a-admin", name: "A admin", email: "a@x.test", role: "admin", companyId: CO },
    { id: "a-agent", name: "A agent", email: "a2@x.test", role: "agent", companyId: CO },
    { id: "b-admin", name: "B admin", email: "b@x.test", role: "admin", companyId: OTHER_CO },
    { id: "p-admin", name: "Platform", email: "p@x.test", role: "admin", companyId: null, platformRole: "admin" },
  ]);
  await owner.db.insert(s.contact).values([
    { phone: "971500000001", name: "A customer", companyId: CO },
    { phone: "971500000001", name: "B customer, same phone", companyId: OTHER_CO },
  ]);
  await owner.db.insert(s.whatsappNumber).values([
    { phone: "971511111111", label: "A sales", type: "sales", deviceId: "dev-a", companyId: CO },
    { phone: "971522222222", label: "B sales", type: "sales", deviceId: "dev-b", companyId: OTHER_CO },
  ]);
});
afterAll(async () => {
  await app.pool.end();
  await owner.pool.end();
});

describe("company isolation", () => {
  it("the same phone can be a customer of two companies, each sees only its own", async () => {
    const a = await withActor(adminA, (tx) => tx.select().from(s.contact), app.db);
    const b = await withActor(adminB, (tx) => tx.select().from(s.contact), app.db);
    expect(a.map((c) => c.name)).toEqual(["A customer"]);
    expect(b.map((c) => c.name)).toEqual(["B customer, same phone"]);
  });

  it("an admin cannot write a row into another company", async () => {
    await expect(
      withActor(adminA, (tx) => tx.insert(s.contact).values({ phone: "971500000009", companyId: OTHER_CO }), app.db),
    ).rejects.toThrow();
    await expect(withActor(adminA, (tx) => tx.update(s.contact).set({ name: "hacked" }).where(eq(s.contact.companyId, OTHER_CO)).returning(), app.db)).resolves.toEqual([]);
  });

  it("staff lists, numbers and settings are per company", async () => {
    const users = await withActor(adminA, (tx) => tx.select({ id: s.user.id }).from(s.user), app.db);
    expect(users.map((u) => u.id).sort()).toEqual(["a-admin", "a-agent"]);
    const nums = await withSystem(OTHER_CO, (tx) => tx.select({ label: s.whatsappNumber.label }).from(s.whatsappNumber), app.db);
    expect(nums).toEqual([{ label: "B sales" }]);
    await withActor(adminA, (tx) => tx.insert(s.setting).values({ key: "k", value: "a" }), app.db);
    await withActor(adminB, (tx) => tx.insert(s.setting).values({ key: "k", value: "b" }), app.db);
    const [sb] = await withActor(adminB, (tx) => tx.select().from(s.setting).where(eq(s.setting.key, "k")), app.db);
    expect(sb.value).toBe("b");
  });

  it("no company set means no data at all", async () => {
    const rows = await app.db.select().from(s.contact);
    expect(rows).toEqual([]);
  });

  it("a past-number record in another company never takes a device's messages", async () => {
    await withSystem(CO, (tx) => tx.insert(s.whatsappNumber).values({ type: "sales", label: "old A", status: "archive", deviceId: "dev-old", phone: null }), app.db);
    await withSystem(OTHER_CO, (tx) => tx.insert(s.whatsappNumber).values({ type: "sales", label: "new B", status: "connected", deviceId: "dev-new", phone: "971533333333" }), app.db);
    expect(await companyOfNumber("dev-old", null, app.db)).toBeNull();
    expect(await companyOfNumber("dev-new", "971533333333", app.db)).toBe(OTHER_CO);
    // a known device that matches no live row does not fall back to the phone
    expect(await companyOfNumber("dev-x", "971511111111", app.db)).toBeNull();
  });

  it("an incoming message goes to the company that owns the number", async () => {
    expect(await companyOfNumber("dev-b", null, app.db)).toBe(OTHER_CO);
    expect(await companyOfNumber(null, "971511111111", app.db)).toBe(CO);
    expect(await companyOfNumber("unknown", null, app.db)).toBeNull();
    const cid = (await companyOfNumber("dev-b", null, app.db))!;
    const r = await withSystem(
      cid,
      (tx) =>
        ingestEvent(tx, { type: "message", deviceId: "dev-b", devicePhone: "971522222222", externalId: "m1", contactPhone: "971500000777", contactName: "New", fromMe: false, body: "hi", media: null, at: new Date() }),
      app.db,
    );
    expect(r.kind).toBe("message");
    const [c] = await owner.db.select().from(s.contact).where(eq(s.contact.phone, "971500000777"));
    expect(c.companyId).toBe(OTHER_CO);
  });

  it("'sees all contacts' widens an agent's view inside their company only", async () => {
    const own = await withActor(agentA, (tx) => tx.select().from(s.contact), app.db);
    expect(own).toEqual([]);
    const all = await withActor({ ...agentA, seeAll: true }, (tx) => tx.select({ name: s.contact.name }).from(s.contact), app.db);
    expect(all).toEqual([{ name: "A customer" }]);
  });
});

describe("platform and permissions", () => {
  it("a platform admin creates a company with its owner and default types", async () => {
    const r = await createCompany(platformAdmin, { name: "New Co", owner: { name: "Owner", email: "o@new.test", password: "long-password-1" } }, app.db);
    expect(r.slug).toBe("new-co");
    const types = await withSystem(r.companyId, (tx) => tx.select().from(s.workItemType), app.db);
    // only workflows and fields that suit any business: no sales-request or VIP workflow, no trade fields
    expect(types.map((t) => t.key).sort()).toEqual(["complaint", "general_inquiry", "rating", "refund"]);
    const [fields] = await withSystem(r.companyId, (tx) => tx.select().from(s.setting).where(eq(s.setting.key, "contact_fields")), app.db);
    const keys = (fields.value as { key: string }[]).map((f) => f.key);
    expect(keys).toContain("company_name");
    expect(keys).not.toContain("profession");
    expect(keys).not.toContain("worker_name");
    const [u] = await owner.db.select().from(s.user).where(eq(s.user.id, r.ownerId));
    expect(u).toMatchObject({ role: "admin", companyId: r.companyId });
    await expect(createCompany({ id: "x", platformRole: "staff" }, { name: "Nope", owner: { name: "o", email: "n@n.test", password: "long-password-1" } }, app.db)).rejects.toThrow("forbidden");
  });

  it("a platform user switches into a company, acts as its admin, and it is audited", async () => {
    await owner.db.insert(s.session).values({ id: "sess-p", token: "t", userId: "p-admin", expiresAt: new Date(Date.now() + 1e6) });
    expect((await loadSessionUser("p-admin", "sess-p", owner.db))?.companyId).toBeNull();
    await switchCompany(platformAdmin, "sess-p", OTHER_CO, app.db);
    const u = (await loadSessionUser("p-admin", "sess-p", owner.db))!;
    expect(u).toMatchObject({ companyId: OTHER_CO, actingAsPlatform: true, role: "admin" });
    const seen = await withActor(actorOf(u), (tx) => tx.select({ name: s.contact.name }).from(s.contact), app.db);
    expect(seen).toEqual([{ name: "B customer, same phone" }]);
    const log = await owner.db.select().from(s.auditLog).where(eq(s.auditLog.action, "platform.entered"));
    expect(log[0]).toMatchObject({ companyId: OTHER_CO, actorUserId: "p-admin" });
    await expect(switchCompany({ id: "a-admin", platformRole: null }, "sess-p", CO, app.db)).rejects.toThrow("forbidden");
  });

  it("company admins set permissions only for their own staff", async () => {
    const clean = await setUserPermissions(adminA, "a-agent", { contacts: { level: "read", extras: { see_all: true, bogus: true } }, nope: { level: "write" } }, app.db);
    expect(clean).toEqual({ contacts: { level: "read", extras: { see_all: true } } });
    await expect(setUserPermissions(adminA, "b-admin", { inbox: { level: "read" } }, app.db)).rejects.toThrow("user not found");
    await expect(setUserPermissions(agentA, "a-agent", {}, app.db)).rejects.toThrow("forbidden");
    const u = (await loadSessionUser("a-agent", null, owner.db))!;
    expect(actorOf(u)).toMatchObject({ companyId: CO, seeAll: true });
  });

  it("a feature turned off for the company is hidden for everyone in it", async () => {
    await setCompanyFeatures(platformAdmin, CO, { contacts: false, junk: false }, app.db);
    const [c] = await owner.db.select().from(s.company).where(eq(s.company.id, CO));
    expect(c.features).toEqual({ contacts: false });
    await setUserPermissions(adminA, "a-agent", { contacts: { level: "read", extras: { see_all: true } } }, app.db);
    const u = (await loadSessionUser("a-agent", null, owner.db))!;
    expect(actorOf(u).kind === "user" && actorOf(u)).toMatchObject({ seeAll: false });
  });
});

describe("company creation is all-or-nothing", () => {
  const admin = { id: "padmin2", platformRole: "admin" as const };
  it("refuses an email that already has an account, and leaves no company behind", async () => {
    await owner.pool.query(`INSERT INTO "user" (id, name, email, company_id) VALUES ('taken', 'T', 'taken@x.test', $1)`, [CO]);
    const before = (await owner.pool.query(`SELECT count(*)::int n FROM company`)).rows[0].n;
    await expect(createCompany(admin, { name: "Dup Co", owner: { name: "O", email: "Taken@X.test", password: "long-password-1" } }, app.db)).rejects.toThrow(/already has an account/);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM company`)).rows[0].n).toBe(before);
  });
  it("an empty company can be deleted, one with users cannot", async () => {
    const [c] = (await owner.pool.query(`INSERT INTO company (name, slug) VALUES ('Empty', 'empty') RETURNING id`)).rows;
    await expect(deleteEmptyCompany(admin, CO, app.db)).rejects.toThrow(/has users/);
    await deleteEmptyCompany(admin, c.id, app.db);
    expect((await owner.pool.query(`SELECT 1 FROM company WHERE id = $1`, [c.id])).rowCount).toBe(0);
  });
});
