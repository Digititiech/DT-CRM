import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO, OTHER_CO } from "./helpers";
import { ensureHouse, houseId, syncTenant, sweepHouse, convertProspect } from "../src/lib/platform/house";
import { pauseCompany, stopCompany } from "../src/lib/platform/lifecycle";
import { setCompanyPlan, setCompanyService, sweepSubscriptions } from "../src/lib/platform/plans";
import { archiveCompany } from "../src/lib/delete/service";
import { companiesWithStats } from "../src/lib/platform/stats";
import { listStaff, setHouseConsoleAccess, canPlatform } from "../src/lib/platform/staff";
import { receiveLead } from "../src/lib/platform/leads";
import { loadSessionUser } from "../src/lib/session";

const app = appDb();
const owner = ownerDb();
const admin = { id: "root", platformRole: "admin" as const, platformPermissions: {} };
const staff = { id: "st", platformRole: "staff" as const, platformPermissions: { "companies.edit": true } };
const q = async (sql: string, p: unknown[] = []) => (await owner.pool.query(sql, p)).rows;
const DAY = 86_400_000;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await owner.pool.query(`DELETE FROM company WHERE is_operator`);
  await owner.pool.query(`DELETE FROM platform_setting WHERE key IN ('plans','config','house.synced')`);
  await q(`INSERT INTO "user" (id, name, email, role, company_id, email_verified, phone) VALUES ('own1','مالك','own@co.test','admin',$1,true,'971501112233')`, [CO]);
  await q(`INSERT INTO session (id, user_id, token, expires_at, created_at, updated_at) VALUES ('s1','own1','tok1', now() + interval '1 day', now(), now())`);
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

const houseContact = async (h: string, cid: string) => (await q(`SELECT * FROM contact WHERE company_id=$1 AND external_id=$2`, [h, `tenant:${cid}`]))[0];
const accountCard = async (h: string, contactId: string) =>
  (await q(`SELECT w.* FROM work_item w JOIN work_item_type t ON t.id=w.type_id WHERE w.company_id=$1 AND t.key='platform_account' AND w.contact_id=$2`, [h, contactId]))[0];

describe("platform CRM (house)", () => {
  it("is created once by the admin, with its workflows, and mirrors every subscriber", async () => {
    await expect(ensureHouse(staff, "X", app.db)).rejects.toThrow(/platform admin/);
    const { id, created } = await ensureHouse(admin, "ديجيتك", app.db);
    expect(created).toBe(true);
    expect((await ensureHouse(admin, "again", app.db)).created).toBe(false);
    const types = await q(`SELECT key FROM work_item_type WHERE company_id=$1 ORDER BY position`, [id]);
    expect(types.map((r) => r.key)).toEqual(["platform_prospect", "platform_onboarding", "platform_account", "platform_renewal", "platform_support"]);
    const c = await houseContact(id, CO);
    expect(c.phone).toBe("971501112233");
    expect(c.custom).toMatchObject({ company_name: "Test company", tenant_status: "active", tenant_users: 1 });
    expect(c.custom.tenant_last_login).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const other = await houseContact(id, OTHER_CO);
    expect(other.phone).toMatch(/^tenant-/); // no phone known: placeholder that can never be messaged
    expect(other.dnd).toBe(true);
    expect((await accountCard(id, c.id)).stage).toBe("active");
    // The house is not a subscriber: hidden from tenant lists, never paused, stopped, suspended or deleted.
    expect((await companiesWithStats(admin, app.db)).map((x) => x.id)).not.toContain(id);
    await expect(pauseCompany(admin, id, {}, app.db)).rejects.toThrow(/own company/);
    await expect(stopCompany(admin, id, app.db)).rejects.toThrow(/own company/);
    await expect(archiveCompany(admin, id, "حذف", app.db)).rejects.toThrow(/own company/);
    await expect(setCompanyService(admin, id, { status: "suspended" }, app.db)).rejects.toThrow(/always active/);
    await q(`UPDATE company SET subscription_ends_at=now() - interval '60 days' WHERE id=$1`, [id]);
    await sweepSubscriptions(app.db);
    expect((await q(`SELECT status FROM company WHERE id=$1`, [id]))[0].status).toBe("active");
  });

  it("every change lands on the account card: stage follows the status, with a note", async () => {
    const { id } = await ensureHouse(admin, "H", app.db);
    await setCompanyPlan(admin, CO, "basic", app.db);
    await pauseCompany(admin, CO, { extend: true }, app.db);
    const c = await houseContact(id, CO);
    expect(c.custom).toMatchObject({ tenant_status: "paused", tenant_plan: "basic" });
    const card = await accountCard(id, c.id);
    expect(card.stage).toBe("paused");
    const notes = await q(`SELECT body FROM work_item_note WHERE work_item_id=$1 ORDER BY created_at`, [card.id]);
    expect(notes.map((n) => n.body).join(" | ")).toMatch(/الباقة.*\|.*أُوقفت مؤقتاً/);
    await syncTenant(id, "x", app.db); // syncing the house itself does nothing
    expect((await q(`SELECT count(*)::int n FROM contact WHERE company_id=$1 AND external_id=$2`, [id, `tenant:${id}`]))[0].n).toBe(0);
  });

  it("opens one renewal card per due date, never for partner plans", async () => {
    const { id } = await ensureHouse(admin, "H", app.db);
    const now = new Date("2026-12-26T08:00:00Z");
    await q(`UPDATE company SET subscription_ends_at=$2 WHERE id=$1`, [CO, new Date(now.getTime() + 5 * DAY)]);
    await q(`UPDATE company SET plan='partner', subscription_ends_at=$2 WHERE id=$1`, [OTHER_CO, new Date(now.getTime() + 5 * DAY)]);
    expect(await sweepHouse(app.db, now, { noticeDays: 14, freePlans: ["partner"] })).toBe(1);
    expect(await sweepHouse(app.db, now, { noticeDays: 14, freePlans: ["partner"] })).toBe(0);
    const [r] = await q(`SELECT w.title, w.data FROM work_item w JOIN work_item_type t ON t.id=w.type_id WHERE w.company_id=$1 AND t.key='platform_renewal'`, [id]);
    expect(r.title).toContain("Test company");
    expect(r.data.due_date).toBe("2026-12-31");
  });

  it("a won prospect becomes a company: card won, onboarding opened, same customer record", async () => {
    const { id } = await ensureHouse(admin, "H", app.db);
    const [ct] = await q(`INSERT INTO contact (company_id, phone, name, email) VALUES ($1,'971509998877','سالم','salem@new.test') RETURNING id`, [id]);
    const [pt] = await q(`SELECT id FROM work_item_type WHERE company_id=$1 AND key='platform_prospect'`, [id]);
    const [card] = await q(`INSERT INTO work_item (company_id, type_id, contact_id, stage, title) VALUES ($1,$2,$3,'proposal','مكتب سالم') RETURNING id`, [id, pt.id, ct.id]);
    await expect(convertProspect(staff, card.id, { name: "N", plan: "pro", trialDays: 0, ownerName: "o", ownerEmail: "o@o.test" }, app.db)).rejects.toThrow(/forbidden/);
    // Invites need platform mail; give the owner a password path by setting mail env for the test.
    process.env.SMTP_HOST = "smtp.test"; process.env.SMTP_USER = "u"; process.env.SMTP_PASS = "p";
    const made = await convertProspect(admin, card.id, { name: "مكتب سالم", plan: "pro", trialDays: 14, ownerName: "سالم", ownerEmail: "salem@new.test" }, app.db);
    delete process.env.SMTP_HOST; delete process.env.SMTP_USER; delete process.env.SMTP_PASS;
    const [co] = await q(`SELECT plan, status FROM company WHERE id=$1`, [made.companyId]);
    expect(co).toMatchObject({ plan: "pro", status: "trial" });
    const [w] = await q(`SELECT status, data FROM work_item WHERE id=$1`, [card.id]);
    expect(w.status).toBe("won");
    expect(w.data.tenant_id).toBe(made.companyId);
    const linked = await houseContact(id, made.companyId);
    expect(linked.id).toBe(ct.id); // no duplicate customer
    const ob = await q(`SELECT w.stage FROM work_item w JOIN work_item_type t ON t.id=w.type_id WHERE t.key='platform_onboarding' AND w.contact_id=$1`, [ct.id]);
    expect(ob).toEqual([{ stage: "created" }]);
    expect(await houseId(app.db)).toBe(id);
  });
  it("an employee of the platform CRM can also get platform-console access; subscriber staff never", async () => {
    const { id } = await ensureHouse(admin, "H", app.db);
    await q(`INSERT INTO "user" (id, name, email, role, company_id, email_verified) VALUES ('rep1','مندوب','rep@house.test','agent',$1,true)`, [id]);
    await expect(setHouseConsoleAccess(staff, "rep1", { enabled: true, perms: {} }, app.db)).rejects.toThrow(/forbidden/);
    await expect(setHouseConsoleAccess(admin, "own1", { enabled: true, perms: {} }, app.db)).rejects.toThrow(/only employees/);
    await setHouseConsoleAccess(admin, "rep1", { enabled: true, perms: { "companies.enter": true, staff: true } }, app.db);
    const me = await loadSessionUser("rep1", null, app.db);
    expect(me).toMatchObject({ companyId: id, companyIsOperator: true, platformRole: "staff", role: "agent" });
    expect(canPlatform({ id: "rep1", platformRole: "staff", platformPermissions: me!.platformPermissions }, "companies.enter")).toBe(true);
    expect(me!.platformPermissions.staff).toBeUndefined(); // never grantable
    expect((await listStaff(admin, app.db)).find((p) => p.id === "rep1")?.inHouse).toBe(true);
    await setHouseConsoleAccess(admin, "rep1", { enabled: false, perms: {} }, app.db);
    expect((await loadSessionUser("rep1", null, app.db))?.platformRole).toBeNull();
  });

  it("a request from the sales page becomes one prospect with a card, a note and an alert", async () => {
    const ask = { company: "مؤسسة الواحة", name: "سعاد", phone: "0501234567", plan: "pro", users: "6", numbers: "2", note: "أرقام كثيرة", lang: "ar" };
    await expect(receiveLead(ask, app.db)).rejects.toThrow(/not been opened/);
    const { id } = await ensureHouse(admin, "ديجيتك", app.db);
    await expect(receiveLead({ ...ask, company: " " }, app.db)).rejects.toMatchObject({ field: "company" });
    await expect(receiveLead({ ...ask, phone: "12" }, app.db)).rejects.toMatchObject({ field: "phone" });
    const a = await receiveLead(ask, app.db);
    const b = await receiveLead({ ...ask, phone: "+971 50 123 4567", note: "مرة ثانية", plan: "full" }, app.db);
    expect(a.fresh).toBe(true);
    expect(b).toEqual({ ...a, fresh: false });
    const cards = await q(`SELECT w.*, t.key FROM work_item w JOIN work_item_type t ON t.id=w.type_id WHERE w.contact_id=$1`, [a.contactId]);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ company_id: id, key: "platform_prospect", source: "form_link", data: { plan_interest: "pro", lead_source: "website" } });
    expect((await q(`SELECT body FROM work_item_note WHERE work_item_id=$1`, [a.cardId])).map((r) => r.body).join("\n")).toMatch(/أرقام كثيرة[\s\S]*مرة ثانية/);
    expect(await q(`SELECT 1 FROM contact WHERE company_id<>$1 AND phone='971501234567'`, [id])).toHaveLength(0);
  });
});
