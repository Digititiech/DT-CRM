import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { getPlans, savePlans, setCompanyExtras, subscriptionPrice, setCompanyPlan, setCompanyService, sweepSubscriptions, serviceNotice, assertWithinLimit } from "../src/lib/platform/plans";
import { canPlatform } from "../src/lib/platform/staff";
import { withSystem } from "../src/db/client";
import { companiesWithStats, platformAudit } from "../src/lib/platform/stats";

const app = appDb();
const owner = ownerDb();
const admin = { id: "root", platformRole: "admin" as const };
const staff = { id: "st", platformRole: "staff" as const, platformPermissions: { "companies.edit": true } };
const viewer = { id: "v", platformRole: "staff" as const, platformPermissions: {} };
const q = async (sql: string, p: unknown[] = []) => (await owner.pool.query(sql, p)).rows;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await owner.pool.query(`DELETE FROM platform_setting WHERE key='plans'`);
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("packages and service", () => {
  it("platform permissions: admin all, staff by grant, mail/staff admin-only", () => {
    expect(canPlatform(admin, "staff")).toBe(true);
    expect(canPlatform(staff, "companies.edit")).toBe(true);
    expect(canPlatform(staff, "plans")).toBe(false);
    expect(canPlatform({ ...staff, platformPermissions: { staff: true } }, "staff")).toBe(false);
    expect(canPlatform(viewer, "companies.view")).toBe(true);
    expect(canPlatform({ id: "x", platformRole: null }, "companies.view")).toBe(false);
  });

  it("changing the package rewrites features and limits; plans are editable", async () => {
    await setCompanyPlan(staff, CO, "basic", app.db);
    let [c] = await q(`SELECT plan, features, limits FROM company WHERE id=$1`, [CO]);
    expect(c.plan).toBe("basic");
    expect(c.features.campaigns).toBe(false);
    expect(c.features.inbox).toBe(true);
    expect(c.limits).toMatchObject({ users: 5, numbers: 2, storageGb: 5 });
    await expect(savePlans(staff, {}, app.db)).rejects.toThrow(/forbidden/);
    await savePlans(admin, { basic: { features: ["inbox", "campaigns"], limits: { users: 3 } } }, app.db);
    expect((await getPlans(app.db)).basic.limits.users).toBe(3);
    await setCompanyPlan(admin, CO, "basic", app.db);
    [c] = await q(`SELECT features FROM company WHERE id=$1`, [CO]);
    expect(c.features.campaigns).toBe(true);
    expect((await q(`SELECT action FROM audit_log WHERE action='platform.plan'`)).length).toBe(2);
  });

  it("a change can be given to companies already on the package, without touching what was set by hand", async () => {
    await setCompanyPlan(admin, CO, "pro", app.db);
    await q(`UPDATE company SET features = features || '{"campaigns":false}' WHERE id=$1`, [CO]);
    const { pro } = await getPlans(app.db);
    const on = async () => (await q(`SELECT features FROM company WHERE id=$1`, [CO]))[0].features;
    expect(await on()).toMatchObject({ flows: true, flows_time: true });
    await savePlans(admin, { pro: { features: pro.features.filter((f) => f !== "flows_api") } }, app.db);
    expect((await on()).flows_api).toBe(true); // not asked to apply
    await savePlans(admin, { pro: { features: pro.features.filter((f) => !f.startsWith("flows")) } }, app.db, true);
    expect(await on()).toMatchObject({ flows: false, flows_time: false, campaigns: false, reports: true });
  });

  it("prices, a timed offer, and paid extras that raise the limit and survive a package change", async () => {
    expect((await getPlans(app.db)).full.limits).toMatchObject({ users: 20, numbers: 5 });
    await savePlans(admin, { basic: { pricing: { currency: "AED", monthly: "100", yearly: "1000", extraNumber: "25", extraUser: "", offer: { on: true, label: "x", monthly: "70", yearly: "", endsOn: "2026-12-31" } } } }, app.db);
    const { basic, partner } = await getPlans(app.db);
    const during = new Date("2026-12-31T12:00:00Z");
    const after = new Date("2027-01-01T00:00:00Z");
    expect(subscriptionPrice(basic, { extraNumbers: 2 }, "monthly", during)).toMatchObject({ total: 120, offer: true });
    expect(subscriptionPrice(basic, { extraNumbers: 2 }, "monthly", after)).toMatchObject({ total: 150, offer: false });
    expect(subscriptionPrice(basic, { extraNumbers: 2 }, "yearly", during)).toMatchObject({ total: 1600, offer: false }); // no yearly offer price
    expect(subscriptionPrice(partner, {}, "monthly")).toBeNull();

    await expect(setCompanyExtras(viewer, CO, { extraUsers: 1 }, app.db)).rejects.toThrow(/forbidden/);
    await q(`UPDATE company SET limits='{"users":1}' WHERE id=$1`, [CO]);
    await q(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ('a','a','a@x.test','admin',$1)`, [CO]);
    await setCompanyExtras(staff, CO, { extraUsers: "1", extraNumbers: "3" }, app.db);
    await withSystem(CO, (tx) => assertWithinLimit(tx, CO, "users"), app.db); // 1 + 1 bought
    await setCompanyPlan(admin, CO, "basic", app.db);
    const [c] = await q(`SELECT limits FROM company WHERE id=$1`, [CO]);
    expect(c.limits).toMatchObject({ users: 5, extraUsers: 1, extraNumbers: 3 });
  });

  it("limits block a new employee past the package", async () => {
    await q(`UPDATE company SET limits='{"users":1,"numbers":null}' WHERE id=$1`, [CO]);
    await withSystem(CO, (tx) => assertWithinLimit(tx, CO, "users"), app.db);
    await q(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ('a','a','a@x.test','admin',$1)`, [CO]);
    await expect(withSystem(CO, (tx) => assertWithinLimit(tx, CO, "users"), app.db)).rejects.toThrow(/limit reached: users 1/);
    await withSystem(CO, (tx) => assertWithinLimit(tx, CO, "numbers"), app.db);
  });

  it("trials end and unpaid subscriptions are suspended after 7 days' grace", async () => {
    const now = new Date("2026-12-25T00:00:00Z");
    await setCompanyService(admin, CO, { status: "active", subscriptionEndsAt: new Date("2026-12-20T00:00:00Z") }, app.db);
    expect(serviceNotice({ status: "active", trialEndsAt: null, subscriptionEndsAt: new Date("2026-12-20T00:00:00Z") }, now)).toMatchObject({ kind: "grace", days: 2 });
    expect(await sweepSubscriptions(app.db, now)).toBe(0);
    expect(await sweepSubscriptions(app.db, new Date("2026-12-27T00:00:01Z"))).toBe(1);
    expect((await q(`SELECT status FROM company WHERE id=$1`, [CO]))[0].status).toBe("suspended");
    expect(serviceNotice({ status: "trial", trialEndsAt: new Date("2026-12-30T00:00:00Z"), subscriptionEndsAt: null }, now)).toMatchObject({ kind: "trial", days: 5 });
    await expect(setCompanyService(viewer, CO, { status: "active" }, app.db)).rejects.toThrow(/forbidden/);
  });

  it("cross-company figures only through the platform helpers", async () => {
    await q(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ('a','a','a@x.test','admin',$1)`, [CO]);
    await q(`INSERT INTO contact (company_id, phone) VALUES ($1,'971500000001'), ($1,'971500000002')`, [CO]);
    const list = await companiesWithStats(viewer, app.db);
    expect(list.find((c) => c.id === CO)?.stats).toMatchObject({ users: 1, contacts: 2 });
    await expect(app.pool.query(`select * from app.platform_company_stats()`)).rejects.toThrow(/platform only/);
    await setCompanyPlan(admin, CO, "pro", app.db);
    await expect(platformAudit(viewer, null, app.db)).rejects.toThrow(/forbidden/);
    expect((await platformAudit(admin, null, app.db))[0].action).toBe("platform.plan");
  });
});
