import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData } from "./helpers";
import { customizeDemo, ensureDemo, resetDemo, setDemoLink, visitorForToken, demoCompanyId, autoResetDemo, DEMO_REFUSED } from "../src/lib/platform/demo";
import { setMessagingForTests } from "../src/lib/messaging";
import { sendInConversation } from "../src/lib/inbox/service";
import { startLinking } from "../src/lib/admin/numbers";
import { createCampaign } from "../src/lib/campaigns/service";
import { createUser } from "../src/lib/admin/users";
import { sendMail } from "../src/lib/mail/mailer";
import { activeCompanyIds } from "../src/lib/tenancy";
import { companiesWithStats } from "../src/lib/platform/stats";
import { loadSessionUser } from "../src/lib/session";

const app = appDb();
const owner = ownerDb();
const admin = { id: "root", platformRole: "admin" as const, platformPermissions: {} };
const staff = { id: "st", platformRole: "staff" as const, platformPermissions: {} };
const q = async (sql: string, p: unknown[] = []) => (await owner.pool.query(sql, p)).rows;
// Any call to WhatsApp from the demo is a failure of the test.
const boom = new Proxy({}, { get: () => () => { throw new Error("provider must not be called from the demo"); } });

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await owner.pool.query(`DELETE FROM company WHERE is_demo`);
  await owner.pool.query(`DELETE FROM platform_setting WHERE key = 'demo'`);
  setMessagingForTests(boom as never);
});
afterAll(async () => {
  setMessagingForTests(null);
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

const visitorActor = async (companyId: string) => {
  const [u] = await q(`SELECT id FROM "user" WHERE company_id=$1 AND role='admin'`, [companyId]);
  return { kind: "user" as const, userId: u.id as string, role: "admin" as const, companyId };
};

describe("demo account", () => {
  it("is created with sample data, hidden from subscribers, and skipped by the worker", async () => {
    await expect(ensureDemo(staff, app.db)).rejects.toThrow(/forbidden/);
    const { id, created } = await ensureDemo(admin, app.db);
    expect(created).toBe(true);
    const [n] = await q(`SELECT (SELECT count(*)::int FROM contact WHERE company_id=$1) c, (SELECT count(*)::int FROM conversation WHERE company_id=$1) v, (SELECT count(*)::int FROM work_item WHERE company_id=$1) w, (SELECT count(*)::int FROM task WHERE company_id=$1) t`, [id]);
    expect(n).toEqual({ c: 64, v: 40, w: 46, t: 12 });
    expect(await activeCompanyIds(app.db)).not.toContain(id);
    expect((await companiesWithStats(admin, app.db)).map((c) => c.id)).not.toContain(id);
    const [ph] = await q(`SELECT count(*)::int n FROM contact WHERE company_id=$1 AND phone NOT LIKE '97150000%'`, [id]);
    expect(ph.n).toBe(0); // only the invented number block
  });

  it("nothing leaves it: messages simulated, no linking, no campaign launch, no new logins, no mail", async () => {
    const { id } = await ensureDemo(admin, app.db);
    const a = await visitorActor(id);
    const [cv] = await q(`SELECT id FROM conversation WHERE company_id=$1 LIMIT 1`, [id]);
    await sendInConversation(a, cv.id, { kind: "text", text: "تجربة" });
    const [m] = await q(`SELECT status, external_id FROM message WHERE conversation_id=$1 AND body='تجربة'`, [cv.id]);
    expect(m.status).toBe("sent");
    expect(m.external_id).toMatch(/^demo-out-/);
    const [num] = await q(`SELECT id FROM whatsapp_number WHERE company_id=$1 LIMIT 1`, [id]);
    await expect(startLinking(a, num.id)).rejects.toThrow(DEMO_REFUSED);
    await expect(createCampaign(a, { name: "x", numberId: num.id, audience: { contactQuery: "" }, bodyAr: "مرحبا", bodyEn: "" })).rejects.toThrow(DEMO_REFUSED);
    await expect(createUser(a, { name: "x", email: "x@x.test", role: "agent", password: "long-enough-pw" })).rejects.toThrow(DEMO_REFUSED);
    expect(await sendMail({ to: "a@b.test", subject: "s", html: "h", text: "t", kind: "test", companyId: id }, { db: app.db })).toBe("skipped");
  });

  it("visitor link: off by default, signs into the demo admin, renew cancels the old link", async () => {
    await ensureDemo(admin, app.db);
    await expect(setDemoLink(staff, true, false, app.db)).rejects.toThrow(/forbidden/);
    const t1 = await setDemoLink(admin, true, false, app.db);
    const uid = await visitorForToken(t1, app.db);
    expect(uid).toBeTruthy();
    const me = await loadSessionUser(uid!, null, app.db);
    expect(me).toMatchObject({ companyIsDemo: true, role: "admin", platformRole: null });
    expect(await visitorForToken("x".repeat(t1.length), app.db)).toBeNull();
    const t2 = await setDemoLink(admin, true, true, app.db);
    expect(await visitorForToken(t1, app.db)).toBeNull();
    await setDemoLink(admin, false, false, app.db);
    expect(await visitorForToken(t2, app.db)).toBeNull();
  });

  it("reset builds it again from scratch; daily auto-reset only while the link is on", async () => {
    const { id } = await ensureDemo(admin, app.db);
    await q(`DELETE FROM contact WHERE company_id=$1`, [id]);
    const now = new Date("2026-12-26T08:00:00Z");
    expect(await autoResetDemo(app.db, now)).toBe(false); // link off
    const fresh = await resetDemo(admin, app.db, now);
    expect(fresh).not.toBe(id);
    expect(await demoCompanyId(app.db)).toBe(fresh);
    expect((await q(`SELECT count(*)::int n FROM contact WHERE company_id=$1`, [fresh]))[0].n).toBe(64);
    await setDemoLink(admin, true, false, app.db);
    expect(await autoResetDemo(app.db, new Date(now.getTime() + 3600e3))).toBe(false);
    expect(await autoResetDemo(app.db, new Date(now.getTime() + 25 * 3600e3))).toBe(true);
  });

  it("keeps the names its operator gave it, and its data when the daily reset is off", async () => {
    const { id } = await ensureDemo(admin, app.db);
    await expect(customizeDemo(staff, { company: "x", manager: "x", staff: [], daily: true }, app.db)).rejects.toThrow("forbidden");
    await q(`UPDATE contact SET name='عميلي' WHERE id=(SELECT id FROM contact WHERE company_id=$1 LIMIT 1)`, [id]);
    await customizeDemo(admin, { company: "متجر النخبة", manager: "سالم", staff: ["علي حسن", "منى سعيد", ""], daily: false }, app.db);
    expect(await demoCompanyId(app.db)).toBe(id);
    expect((await q(`SELECT name FROM company WHERE id=$1`, [id]))[0].name).toBe("متجر النخبة");
    const names = async (co: string | null) => (await q(`SELECT name FROM "user" WHERE company_id=$1 ORDER BY name`, [co])).map((u) => u.name).sort();
    const want = ["سالم", "علي حسن", "منى سعيد", "سلمى العلي"].sort(); // an empty name keeps the old one
    expect(await names(id)).toEqual(want);
    await setDemoLink(admin, true, false, app.db);
    expect(await autoResetDemo(app.db, new Date(Date.now() + 5 * 86_400_000))).toBe(false);
    expect(await q(`SELECT 1 FROM contact WHERE company_id=$1 AND name='عميلي'`, [id])).toHaveLength(1);
    const fresh = await resetDemo(admin, app.db);
    expect(await names(fresh)).toEqual(want);
    expect((await q(`SELECT name FROM company WHERE id=$1`, [fresh]))[0].name).toBe("متجر النخبة");
    expect(await q(`SELECT 1 FROM whatsapp_number WHERE company_id=$1 AND label='مبيعات — علي'`, [fresh])).toHaveLength(1);
  });
});
