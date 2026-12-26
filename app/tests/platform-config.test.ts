import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { getPlatformConfig, savePlatformSection, activeAnnouncement, DEFAULT_CONFIG } from "../src/lib/platform/config";
import { serviceNotice, sweepSubscriptions } from "../src/lib/platform/plans";
import { createCompany } from "../src/lib/platform/companies";
import { archiveCompany } from "../src/lib/delete/service";

const app = appDb();
const owner = ownerDb();
const admin = { id: "root", platformRole: "admin" as const };
const staff = { id: "st", platformRole: "staff" as const, platformPermissions: { "companies.edit": true } };
const q = async (sql: string, p: unknown[] = []) => (await owner.pool.query(sql, p)).rows;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await owner.pool.query(`DELETE FROM platform_setting WHERE key='config'`);
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("platform settings", () => {
  it("defaults until saved; only the platform admin saves; values are checked", async () => {
    const c = await getPlatformConfig(app.db);
    expect(c.billing).toEqual(DEFAULT_CONFIG.billing);
    expect(c.updatedAt).toBeNull();
    await expect(savePlatformSection(staff, "general", { ...c.general, name: "X" }, app.db)).rejects.toThrow(/forbidden/);
    await expect(savePlatformSection(admin, "general", { ...c.general, supportEmail: "not-mail" }, app.db)).rejects.toThrow(/supportEmail/);
    await expect(savePlatformSection(admin, "newCompany", { ...c.newCompany, timeZone: "Mars/Base" }, app.db)).rejects.toThrow(/timeZone/);
    await expect(savePlatformSection(admin, "announcement", { ...c.announcement, active: true, text: "" }, app.db)).rejects.toThrow(/text/);
    await savePlatformSection(admin, "billing", { graceDays: 3, renewNoticeDays: 10 }, app.db);
    await savePlatformSection(admin, "general", { ...c.general, name: "Ops" }, app.db);
    const d = await getPlatformConfig(app.db);
    expect(d.billing).toEqual({ graceDays: 3, renewNoticeDays: 10 }); // saving one section keeps the others
    expect(d.general.name).toBe("Ops");
    // wait range is kept in order
    await savePlatformSection(admin, "newCompany", { ...c.newCompany, campaignWaitMin: 9, campaignWaitMax: 2 }, app.db);
    expect((await getPlatformConfig(app.db)).newCompany.campaignWaitMax).toBe(9);
  });

  it("grace days drive the notice and the automatic suspension", async () => {
    const now = new Date("2026-12-26T08:00:00Z");
    const ended = new Date(now.getTime() - 4 * 86_400_000);
    expect(serviceNotice({ status: "active", trialEndsAt: null, subscriptionEndsAt: ended }, now, { graceDays: 7, renewNoticeDays: 14 })).toMatchObject({ kind: "grace", days: 3 });
    const soon = new Date(now.getTime() + 20 * 86_400_000);
    expect(serviceNotice({ status: "active", trialEndsAt: null, subscriptionEndsAt: soon }, now, { graceDays: 7, renewNoticeDays: 14 })).toBeNull();
    expect(serviceNotice({ status: "active", trialEndsAt: null, subscriptionEndsAt: soon }, now, { graceDays: 7, renewNoticeDays: 30 })).toMatchObject({ kind: "renew" });
    await q(`UPDATE company SET status='active', subscription_ends_at=$2 WHERE id=$1`, [CO, ended]);
    expect(await sweepSubscriptions(app.db, now)).toBe(0); // default 7 days of grace
    await savePlatformSection(admin, "billing", { graceDays: 2, renewNoticeDays: 14 }, app.db);
    expect(await sweepSubscriptions(app.db, now)).toBe(1);
  });

  it("announcement: on/off, audience and end time (UAE)", () => {
    const a = { active: true, text: "صيانة", tone: "warning" as const, audience: "admins" as const, until: "2026-12-26T12:00" };
    expect(activeAnnouncement(a, "admin", new Date("2026-12-26T07:59:00Z"))).toEqual({ text: "صيانة", tone: "warning" });
    expect(activeAnnouncement(a, "agent", new Date("2026-12-26T07:00:00Z"))).toBeNull();
    expect(activeAnnouncement(a, "admin", new Date("2026-12-26T08:00:00Z"))).toBeNull(); // 12:00 UAE = 08:00 UTC
    expect(activeAnnouncement({ ...a, active: false }, "admin")).toBeNull();
  });

  it("new companies start from the platform defaults; archive uses the purge hours", async () => {
    const c = await getPlatformConfig(app.db);
    await savePlatformSection(admin, "newCompany", { ...c.newCompany, timeZone: "Asia/Muscat", currency: "OMR", archiveDays: 30, campaignDailyCap: 50 }, app.db);
    const { companyId } = await createCompany(admin, { name: "Muscat Co", owner: { name: "Owner", email: "o@muscat.test", password: "long-enough-pass" } }, app.db);
    const rows = await q(`SELECT key, value FROM setting WHERE company_id=$1 AND key LIKE 'settings.%'`, [companyId]);
    const by = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    expect(by["settings.region"]).toMatchObject({ timeZone: "Asia/Muscat", currency: "OMR" });
    expect(by["settings.customers"]).toMatchObject({ archiveDays: 30 });
    expect(by["settings.campaigns"]).toMatchObject({ dailyCap: 50 });
    await savePlatformSection(admin, "retention", { companyPurgeHours: 72 }, app.db);
    const now = new Date("2026-12-26T08:00:00Z");
    await archiveCompany(admin, companyId, "حذف", app.db, now);
    const [co] = await q(`SELECT purge_at FROM company WHERE id=$1`, [companyId]);
    expect(new Date(co.purge_at).getTime() - now.getTime()).toBe(72 * 3_600_000);
  });
});
