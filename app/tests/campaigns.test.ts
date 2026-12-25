import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { withSystem } from "../src/db/client";
import { createCampaign, previewAudience, previewCampaign, processCampaigns, setCampaignStatus, applyOptOut } from "../src/lib/campaigns/service";
import { saveSection, DEFAULTS } from "../src/lib/settings/company";

const app = appDb();
const owner = ownerDb();
const admin = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
let promo: string, sales: string, tpl: string;
const SUN_NOON = new Date("2026-12-27T08:00:00Z"); // Sunday 12:00 Dubai
const run = (at: Date, r = 0) => processCampaigns(CO, app.db, { now: () => at, random: () => r, baseUrl: "https://x" });

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef";
  await resetData(owner.pool);
  await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ('boss','boss','b@x.test','admin',$1)`, [CO]);
  [{ id: promo }] = (await owner.pool.query(`INSERT INTO whatsapp_number (company_id, phone, label, type, status) VALUES ($1,'971500000777','ترويج','promotion','connected') RETURNING id`, [CO])).rows;
  [{ id: sales }] = (await owner.pool.query(`INSERT INTO whatsapp_number (company_id, phone, label, type, status) VALUES ($1,'971500000001','مبيعات','sales','connected') RETURNING id`, [CO])).rows;
  [{ id: tpl }] = (await owner.pool.query(`INSERT INTO message_template (company_id, name, body_ar) VALUES ($1,'promo','عرض خاص لك يا {{contact.first_name}}') RETURNING id`, [CO])).rows;
  const [{ id: vip }] = (await owner.pool.query(`INSERT INTO tag (company_id, name) VALUES ($1,'vip') RETURNING id`, [CO])).rows;
  for (let i = 0; i < 25; i++) {
    const [{ id }] = (await owner.pool.query(`INSERT INTO contact (company_id, phone, name, dnd) VALUES ($1,$2,$3,$4) RETURNING id`, [CO, `97150${String(i).padStart(7, "0")}`, `عميل ${i}`, i === 0])).rows;
    if (i < 22) await owner.pool.query(`INSERT INTO contact_tag (company_id, contact_id, tag_id) VALUES ($1,$2,$3)`, [CO, id, vip]);
  }
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("campaigns", () => {
  it("only from a promotion number, audience frozen without opted-out customers", async () => {
    expect(await previewAudience(admin, { tags: ["vip"] })).toBe(21); // 22 tagged, one opted out
    await expect(createCampaign(admin, { name: "x", templateId: tpl, numberId: sales, audience: {} })).rejects.toThrow(/promotion number/);
    const c = await createCampaign(admin, { name: "عيد", templateId: tpl, numberId: promo, audience: { tags: ["vip"] } });
    expect(c.total).toBe(21);
  });

  it("sends in batches with waits, then finishes", async () => {
    const c = await createCampaign(admin, { name: "عيد", templateId: tpl, numberId: promo, audience: { tags: ["vip"] } });
    expect(await run(SUN_NOON)).toBe(10); // batch of 10
    expect(await run(SUN_NOON)).toBe(0); // waiting 5–10 minutes
    const msgs = (await owner.pool.query(`SELECT body, scheduled_at FROM message WHERE status='scheduled' ORDER BY scheduled_at`)).rows;
    expect(msgs[0].body).toMatch(/^عرض خاص لك يا عميل/);
    expect(new Date(msgs[1].scheduled_at).getTime() - new Date(msgs[0].scheduled_at).getTime()).toBe(20_000);
    const later = new Date(SUN_NOON.getTime() + 20 * 60_000);
    expect(await run(later)).toBe(10);
    expect(await run(new Date(later.getTime() + 20 * 60_000))).toBe(1);
    expect((await owner.pool.query(`SELECT status, sent FROM campaign WHERE id=$1`, [c.id])).rows[0]).toEqual({ status: "done", sent: 21 });
  });

  it("respects the daily cap and working hours", async () => {
    await saveSection(admin, "campaigns", { ...DEFAULTS.campaigns, dailyCap: 15 });
    await createCampaign(admin, { name: "c", templateId: tpl, numberId: promo, audience: {} });
    expect(await run(SUN_NOON)).toBe(10);
    expect(await run(new Date(SUN_NOON.getTime() + 15 * 60_000))).toBe(5);
    expect(await run(new Date(SUN_NOON.getTime() + 30 * 60_000))).toBe(0); // cap reached for today
    const [{ next_batch_at }] = (await owner.pool.query(`SELECT next_batch_at FROM campaign`)).rows;
    expect(new Date(next_batch_at).toISOString()).toBe("2026-12-28T04:00:00.000Z"); // Monday 08:00 Dubai
    expect(await run(new Date("2026-12-27T19:00:00Z"))).toBe(0); // 23:00, closed anyway
  });

  it("its own message with a customer field and a video, frozen; live preview for a real customer", async () => {
    await owner.pool.query(`INSERT INTO setting (company_id, key, value) VALUES ($1,'contact_fields',$2) ON CONFLICT (company_id, key) DO UPDATE SET value = excluded.value`, [CO, JSON.stringify([{ key: "city", labelAr: "المدينة", labelEn: "City", type: "text" }])]);
    await owner.pool.query(`UPDATE contact SET custom = '{"city":"العين"}', last_activity_at = now() + interval '1 hour' WHERE name = 'عميل 3'`);
    const p = await previewCampaign(admin, { audience: { tags: ["vip"] }, bodyAr: "يا {{contact.first_name}} من {{field.city}}", bodyEn: "" });
    expect(p).toMatchObject({ count: 21, sample: { name: "عميل 3", real: true }, ar: "يا عميل من العين", en: "يا عميل من العين" });
    await expect(createCampaign(admin, { name: "x", numberId: promo, audience: {} })).rejects.toThrow(/write the message/);
    const c = await createCampaign(admin, { name: "فيديو", numberId: promo, audience: { tags: ["vip"] }, bodyAr: "عرض {{field.city}}", attachment: { path: "2026-12-26/v.mp4", mime: "video/mp4", name: "v.mp4" } });
    await owner.pool.query(`UPDATE message_template SET body_ar = 'changed'`);
    await run(SUN_NOON);
    const rows = (await owner.pool.query(`SELECT m.kind, m.body, m.media_path FROM message m JOIN campaign_recipient r ON r.message_id = m.id WHERE r.campaign_id = $1`, [c.id])).rows;
    expect(rows).toHaveLength(10);
    expect(rows.every((r) => r.kind === "video" && r.media_path === "file:2026-12-26/v.mp4")).toBe(true);
    expect(rows.some((r) => r.body === "عرض العين")).toBe(true);
  });

  it("a template's file is kept when its text is edited", async () => {
    await owner.pool.query(`UPDATE message_template SET attachment_path='t.jpg', attachment_mime='image/jpeg', attachment_name='t.jpg'`);
    const c = await createCampaign(admin, { name: "t", templateId: tpl, keepTemplateMedia: true, numberId: promo, audience: {}, bodyAr: "نص جديد" });
    expect((await owner.pool.query(`SELECT body_ar, attachment_path FROM campaign WHERE id=$1`, [c.id])).rows[0]).toEqual({ body_ar: "نص جديد", attachment_path: "t.jpg" });
  });

  it("pausing stops it; cancelling withdraws queued messages", async () => {
    const c = await createCampaign(admin, { name: "c", templateId: tpl, numberId: promo, audience: {} });
    await setCampaignStatus(admin, c.id, "paused");
    expect(await run(SUN_NOON)).toBe(0);
    await setCampaignStatus(admin, c.id, "running");
    expect(await run(SUN_NOON)).toBe(10);
    await setCampaignStatus(admin, c.id, "cancelled");
    expect((await owner.pool.query(`SELECT count(*)::int n FROM message WHERE status='scheduled'`)).rows[0].n).toBe(0);
    await expect(setCampaignStatus(admin, c.id, "running")).rejects.toThrow(/ended/);
  });

  it("an opt-out word turns on do-not-disturb", async () => {
    const [{ id }] = (await owner.pool.query(`SELECT id FROM contact WHERE dnd = false LIMIT 1`)).rows;
    expect(await withSystem(CO, (tx) => applyOptOut(tx, id, "مرحبا"), app.db)).toBe(false);
    expect(await withSystem(CO, (tx) => applyOptOut(tx, id, " STOP "), app.db)).toBe(true);
    expect((await owner.pool.query(`SELECT dnd FROM contact WHERE id=$1`, [id])).rows[0].dnd).toBe(true);
  });
});
