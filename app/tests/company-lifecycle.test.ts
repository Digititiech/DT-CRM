import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { pauseCompany, resumeCompany, stopCompany, reactivateCompany, resumeDuePauses } from "../src/lib/platform/lifecycle";
import { setCompanyPlan, setCompanyService, sweepSubscriptions, serviceNotice, getPlans } from "../src/lib/platform/plans";
import { activeCompanyIds } from "../src/lib/tenancy";
import { loadSessionUser } from "../src/lib/session";
import { getPlatformConfig, savePlatformSection } from "../src/lib/platform/config";

const app = appDb();
const owner = ownerDb();
const admin = { id: "root", platformRole: "admin" as const };
const viewer = { id: "v", platformRole: "staff" as const, platformPermissions: {} };
const q = async (sql: string, p: unknown[] = []) => (await owner.pool.query(sql, p)).rows;
const DAY = 86_400_000;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await owner.pool.query(`DELETE FROM platform_setting WHERE key IN ('plans','config')`);
  await owner.pool.query(`UPDATE company SET status='active', plan='full', trial_ends_at=NULL, subscription_ends_at=NULL, paused_at=NULL, resume_at=NULL, status_before=NULL, stopped_at=NULL WHERE id=$1`, [CO]);
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("company lifecycle", () => {
  it("pause freezes the clock: resume extends the paid date by the paused time and returns the old status", async () => {
    const t0 = new Date("2026-12-01T08:00:00Z");
    await q(`UPDATE company SET status='trial', trial_ends_at=$2, subscription_ends_at=$3 WHERE id=$1`, [CO, new Date(t0.getTime() + 5 * DAY), new Date(t0.getTime() + 30 * DAY)]);
    await expect(pauseCompany(viewer, CO, {}, app.db, t0)).rejects.toThrow(/forbidden/);
    await pauseCompany(admin, CO, { extend: true }, app.db, t0);
    let [c] = await q(`SELECT status, status_before FROM company WHERE id=$1`, [CO]);
    expect(c).toMatchObject({ status: "paused", status_before: "trial" });
    expect(await activeCompanyIds(app.db)).not.toContain(CO); // worker skips it
    await expect(setCompanyService(admin, CO, { status: "active" }, app.db)).rejects.toThrow(/resume/);
    expect(await sweepSubscriptions(app.db, new Date(t0.getTime() + 40 * DAY))).toBe(0); // a paused company is not auto-suspended
    await resumeCompany(admin, CO, app.db, new Date(t0.getTime() + 10 * DAY));
    [c] = await q(`SELECT status, trial_ends_at, subscription_ends_at, paused_at FROM company WHERE id=$1`, [CO]);
    expect(c.status).toBe("trial");
    expect(c.paused_at).toBeNull();
    expect(new Date(c.trial_ends_at).getTime()).toBe(t0.getTime() + 15 * DAY);
    expect(new Date(c.subscription_ends_at).getTime()).toBe(t0.getTime() + 40 * DAY);
  });

  it("pause without extending, with an automatic resume date", async () => {
    const t0 = new Date("2026-12-01T08:00:00Z");
    const paid = new Date(t0.getTime() + 30 * DAY);
    await q(`UPDATE company SET subscription_ends_at=$2 WHERE id=$1`, [CO, paid]);
    await expect(pauseCompany(admin, CO, { resumeAt: new Date(t0.getTime() - DAY) }, app.db, t0)).rejects.toThrow(/future/);
    await pauseCompany(admin, CO, { resumeAt: new Date(t0.getTime() + 3 * DAY), extend: false }, app.db, t0);
    expect(await resumeDuePauses(app.db, new Date(t0.getTime() + 2 * DAY))).toBe(0);
    expect(await resumeDuePauses(app.db, new Date(t0.getTime() + 3 * DAY))).toBe(1);
    const [c] = await q(`SELECT status, subscription_ends_at FROM company WHERE id=$1`, [CO]);
    expect(c.status).toBe("active");
    expect(new Date(c.subscription_ends_at).getTime()).toBe(paid.getTime());
    const log = await q(`SELECT action FROM audit_log WHERE company_id=$1 AND action LIKE 'platform.%' ORDER BY id`, [CO]);
    expect(log.map((r) => r.action)).toEqual(["platform.paused", "platform.resumed"]);
  });

  it("full stop blocks sign-in but keeps data; reactivate brings it back", async () => {
    await q(`INSERT INTO "user" (id, name, email, role, company_id, email_verified) VALUES ('agent-1', 'Agent', 'a@t.test', 'agent', $1, true)`, [CO]);
    const u = { id: "agent-1" };
    await stopCompany(admin, CO, app.db);
    await expect(stopCompany(admin, CO, app.db)).rejects.toThrow(/already/);
    const blocked = await loadSessionUser(u.id, null, app.db);
    expect(blocked?.companyId).toBeNull();
    expect(blocked?.companyBlocked).toBe("cancelled");
    expect(await activeCompanyIds(app.db)).not.toContain(CO);
    await expect(pauseCompany(admin, CO, {}, app.db)).rejects.toThrow(/cannot be paused/);
    await reactivateCompany(admin, CO, app.db);
    const back = await loadSessionUser(u.id, null, app.db);
    expect(back?.companyId).toBe(CO);
    expect(back?.companyBlocked).toBeNull();
  });

  it("partner plan: no subscription, never auto-suspended, no renewal notice", async () => {
    const plans = await getPlans(app.db);
    expect(plans.partner.billing).toBe("free");
    const now = new Date("2026-12-26T08:00:00Z");
    await q(`UPDATE company SET status='trial', trial_ends_at=$2 WHERE id=$1`, [CO, new Date(now.getTime() - DAY)]);
    await setCompanyPlan(admin, CO, "partner", app.db);
    const [c] = await q(`SELECT status, trial_ends_at, subscription_ends_at FROM company WHERE id=$1`, [CO]);
    expect(c).toMatchObject({ status: "active", trial_ends_at: null, subscription_ends_at: null });
    await q(`UPDATE company SET subscription_ends_at=$2 WHERE id=$1`, [CO, new Date(now.getTime() - 60 * DAY)]);
    expect(await sweepSubscriptions(app.db, now)).toBe(0);
    expect(serviceNotice({ status: "active", trialEndsAt: null, subscriptionEndsAt: new Date(now.getTime() - DAY), plan: "partner" }, now, { graceDays: 7, renewNoticeDays: 14, freePlans: ["partner"] })).toBeNull();
  });

  it("legal pages: the last-updated date moves only when that page's text changes", async () => {
    const cur = (await getPlatformConfig(app.db)).legal;
    await savePlatformSection(admin, "legal", { ...cur, privacyAr: "نص" }, app.db);
    let l = (await getPlatformConfig(app.db)).legal;
    expect(l.privacyUpdated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(l.termsUpdated).toBeNull();
    await savePlatformSection(admin, "legal", { ...l, privacyUpdated: "2000-01-01" }, app.db); // a sent date is ignored
    l = (await getPlatformConfig(app.db)).legal;
    expect(l.privacyUpdated).not.toBe("2000-01-01");
    await expect(savePlatformSection(admin, "operator", { ...(await getPlatformConfig(app.db)).operator, email: "bad" }, app.db)).rejects.toThrow(/email/);
  });
});
