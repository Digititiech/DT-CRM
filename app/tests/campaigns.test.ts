import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { withSystem } from "../src/db/client";
import { addToDraft, createCampaign, listDrafts, updateDraft, previewAudience, previewCampaign, processCampaigns, setCampaignStatus, applyOptOut } from "../src/lib/campaigns/service";
import { saveSection, DEFAULTS } from "../src/lib/settings/company";

const app = appDb();
const owner = ownerDb();
const admin = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
let promo: string, sales: string, tpl: string;
const SUN_NOON = new Date("2027-12-26T08:00:00Z"); // Sunday 12:00 Dubai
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
    await owner.pool.query(`UPDATE whatsapp_number SET status='archive' WHERE id=$1`, [sales]);
    await expect(createCampaign(admin, { name: "x", templateId: tpl, numberId: sales, audience: { contactQuery: "" } })).rejects.toThrow(/linked number/);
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

  it("from each customer's responsible: their number the customer wrote to, else the manager's number; caps per number", async () => {
    await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ('ali','علي','ali@x.test','agent',$1)`, [CO]);
    await owner.pool.query(`UPDATE whatsapp_number SET owner_user_id='ali' WHERE id=$1`, [sales]);
    const ids = (await owner.pool.query(`SELECT id FROM contact WHERE NOT dnd ORDER BY phone LIMIT 4`)).rows.map((r) => r.id);
    // 0: Ali's, wrote to Ali's number · 1: Ali's, never wrote to it · 2: no owner · 3: Ali's, wrote, but Ali's number is offline later
    const cl = await owner.pool.connect();
    await cl.query(`SELECT set_config('app.owner_sync', '1', false)`);
    await cl.query(`UPDATE contact SET owner_user_id='ali' WHERE id = ANY($1)`, [[ids[0], ids[1], ids[3]]]);
    await cl.query(`SELECT set_config('app.owner_sync', '', false)`);
    cl.release();
    for (const i of [0, 3]) {
      const [{ id: cv }] = (await owner.pool.query(`INSERT INTO conversation (company_id, contact_id, number_id) VALUES ($1,$2,$3) RETURNING id`, [CO, ids[i], sales])).rows;
      await owner.pool.query(`INSERT INTO message (company_id, conversation_id, direction, kind, body, status) VALUES ($1,$2,'in','text','مرحبا','received')`, [CO, cv]);
    }
    const [{ id: cv1 }] = (await owner.pool.query(`INSERT INTO conversation (company_id, contact_id, number_id) VALUES ($1,$2,$3) RETURNING id`, [CO, ids[1], sales])).rows;
    await owner.pool.query(`INSERT INTO message (company_id, conversation_id, direction, kind, body, status) VALUES ($1,$2,'out','text','عرض','sent')`, [CO, cv1]);
    const c = await createCampaign(admin, { name: "م", templateId: tpl, numberId: promo, sendFrom: "owner", audience: { contactIds: ids.slice(0, 3) } });
    expect(await run(SUN_NOON)).toBe(3);
    const via = Object.fromEntries((await owner.pool.query(`SELECT contact_id, number_id FROM campaign_recipient WHERE campaign_id=$1`, [c.id])).rows.map((r) => [r.contact_id, r.number_id]));
    expect([via[ids[0]], via[ids[1]], via[ids[2]]]).toEqual([sales, promo, promo]);
    // each number keeps its own pace: the first message on each goes out after one gap
    const m = (await owner.pool.query(`SELECT cv.number_id, min(m.scheduled_at) t FROM message m JOIN conversation cv ON cv.id = m.conversation_id WHERE m.status='scheduled' GROUP BY 1`)).rows;
    expect(new Set(m.map((r) => new Date(r.t).getTime()))).toEqual(new Set([SUN_NOON.getTime() + 20_000]));
    // a disconnected responsible number falls back to the manager's
    await owner.pool.query(`UPDATE whatsapp_number SET status='disconnected' WHERE id=$1`, [sales]);
    const c2 = await createCampaign(admin, { name: "م2", templateId: tpl, numberId: promo, sendFrom: "owner", audience: { contactIds: [ids[3]] } });
    await run(SUN_NOON);
    expect((await owner.pool.query(`SELECT number_id FROM campaign_recipient WHERE campaign_id=$1`, [c2.id])).rows[0].number_id).toBe(promo);
  });

  it("only the ticked employees' numbers carry it; 'only their customers' skips the rest", async () => {
    await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ('ali','علي','ali@x.test','agent',$1), ('sara','سارة','s@x.test','agent',$1)`, [CO]);
    const [{ id: saraNo }] = (await owner.pool.query(`INSERT INTO whatsapp_number (company_id, phone, label, type, status, owner_user_id) VALUES ($1,'971500000002','سارة','sales','connected','sara') RETURNING id`, [CO])).rows;
    await owner.pool.query(`UPDATE whatsapp_number SET owner_user_id='ali' WHERE id=$1`, [sales]);
    const ids = (await owner.pool.query(`SELECT id FROM contact WHERE NOT dnd ORDER BY phone LIMIT 3`)).rows.map((r) => r.id);
    const cl = await owner.pool.connect();
    await cl.query(`SELECT set_config('app.owner_sync', '1', false)`);
    await cl.query(`UPDATE contact SET owner_user_id='ali' WHERE id=$1`, [ids[0]]);
    await cl.query(`UPDATE contact SET owner_user_id='sara' WHERE id=$1`, [ids[1]]);
    cl.release();
    for (const [i, n] of [[0, sales], [1, saraNo]] as const) {
      const [{ id: cv }] = (await owner.pool.query(`INSERT INTO conversation (company_id, contact_id, number_id) VALUES ($1,$2,$3) RETURNING id`, [CO, ids[i], n])).rows;
      await owner.pool.query(`INSERT INTO message (company_id, conversation_id, direction, kind, body, status) VALUES ($1,$2,'in','text','hi','received')`, [CO, cv]);
    }
    // only Ali's number ticked: Sara's customer goes from the fallback
    const a = await createCampaign(admin, { name: "a", templateId: tpl, numberId: promo, sendFrom: "owner", ownerNumbers: [sales], audience: { contactIds: ids } });
    await run(SUN_NOON);
    const via = Object.fromEntries((await owner.pool.query(`SELECT contact_id, number_id FROM campaign_recipient WHERE campaign_id=$1`, [a.id])).rows.map((r) => [r.contact_id, r.number_id]));
    expect([via[ids[0]], via[ids[1]], via[ids[2]]]).toEqual([sales, promo, promo]);
    // only their customers: the audience keeps Ali's customer alone
    const b = await createCampaign(admin, { name: "b", templateId: tpl, numberId: promo, sendFrom: "owner", ownerNumbers: [sales], ownerOnly: true, audience: { contactIds: ids } });
    expect(b.total).toBe(1);
  });

  it("respects the daily cap and working hours", async () => {
    await saveSection(admin, "campaigns", { ...DEFAULTS.campaigns, dailyCap: 15 });
    await createCampaign(admin, { name: "c", templateId: tpl, numberId: promo, audience: { contactQuery: "" } });
    expect(await run(SUN_NOON)).toBe(10);
    expect(await run(new Date(SUN_NOON.getTime() + 15 * 60_000))).toBe(5);
    expect(await run(new Date(SUN_NOON.getTime() + 30 * 60_000))).toBe(0); // cap reached for today
    const [{ next_batch_at }] = (await owner.pool.query(`SELECT next_batch_at FROM campaign`)).rows;
    expect(new Date(next_batch_at).toISOString()).toBe("2027-12-27T04:00:00.000Z"); // Monday 08:00 Dubai
    expect(await run(new Date("2027-12-26T19:00:00Z"))).toBe(0); // 23:00, closed anyway
  });

  it("its own message with a customer field and a video, frozen; live preview for a real customer", async () => {
    await owner.pool.query(`INSERT INTO setting (company_id, key, value) VALUES ($1,'contact_fields',$2) ON CONFLICT (company_id, key) DO UPDATE SET value = excluded.value`, [CO, JSON.stringify([{ key: "city", labelAr: "المدينة", labelEn: "City", type: "text" }])]);
    await owner.pool.query(`UPDATE contact SET custom = '{"city":"العين"}', last_activity_at = now() + interval '1 hour' WHERE name = 'عميل 3'`);
    const p = await previewCampaign(admin, { audience: { tags: ["vip"] }, bodyAr: "يا {{contact.first_name}} من {{field.city}}", bodyEn: "" });
    expect(p).toMatchObject({ count: 21, sample: { name: "عميل 3", real: true }, ar: "يا عميل من العين", en: "يا عميل من العين" });
    await expect(createCampaign(admin, { name: "x", numberId: promo, audience: { contactQuery: "" } })).rejects.toThrow(/write the message/);
    const c = await createCampaign(admin, { name: "فيديو", numberId: promo, audience: { tags: ["vip"] }, bodyAr: "عرض {{field.city}}", attachment: { path: "2027-12-25/v.mp4", mime: "video/mp4", name: "v.mp4" } });
    await owner.pool.query(`UPDATE message_template SET body_ar = 'changed'`);
    await run(SUN_NOON);
    const rows = (await owner.pool.query(`SELECT m.kind, m.body, m.media_path FROM message m JOIN campaign_recipient r ON r.message_id = m.id WHERE r.campaign_id = $1`, [c.id])).rows;
    expect(rows).toHaveLength(10);
    expect(rows.every((r) => r.kind === "video" && r.media_path === "file:2027-12-25/v.mp4")).toBe(true);
    // The opt-out line comes by itself, with a word the program listens for (order of 2027-01-02).
    expect(rows.some((r) => r.body === "عرض العين\n\nلإيقاف هذه الرسائل أرسل: إلغاء")).toBe(true);
  });

  it("a campaign made before the opt-out line existed gets it on what it still has to send", async () => {
    const c = await createCampaign(admin, { name: "قديمة", numberId: promo, audience: { tags: ["vip"] }, bodyAr: "عرض قديم" });
    await owner.pool.query(`UPDATE campaign SET opt_out_ar = NULL, opt_out_en = NULL WHERE id = $1`, [c.id]);
    await run(SUN_NOON);
    const rows = (await owner.pool.query(`SELECT m.body FROM message m JOIN campaign_recipient r ON r.message_id = m.id WHERE r.campaign_id = $1`, [c.id])).rows;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.body === "عرض قديم\n\nلإيقاف هذه الرسائل أرسل: إلغاء")).toBe(true);
  });

  it("a template's file is kept when its text is edited", async () => {
    await owner.pool.query(`UPDATE message_template SET attachment_path='t.jpg', attachment_mime='image/jpeg', attachment_name='t.jpg'`);
    const c = await createCampaign(admin, { name: "t", templateId: tpl, keepTemplateMedia: true, numberId: promo, audience: { contactQuery: "" }, bodyAr: "نص جديد" });
    expect((await owner.pool.query(`SELECT body_ar, attachment_path FROM campaign WHERE id=$1`, [c.id])).rows[0]).toEqual({ body_ar: "نص جديد", attachment_path: "t.jpg" });
  });

  it("any linked number; a stream sends everyone with the chosen gap, only on chosen days and hours, and stops at its end", async () => {
    // Sunday 12:00 Dubai is outside Mon 09:00–11:00: it waits for Monday 09:00.
    const c = await createCampaign(admin, {
      name: "stream", templateId: tpl, numberId: sales, audience: { tags: ["vip"] },
      schedule: { mode: "now", companyHours: false, days: ["mon"], from: "09:00", to: "11:00", gapMin: 30, gapMax: 30, endAt: "2027-12-27T06:00:30Z" },
    });
    expect(await run(SUN_NOON)).toBe(0);
    const [{ next_batch_at }] = (await owner.pool.query(`SELECT next_batch_at FROM campaign WHERE id=$1`, [c.id])).rows;
    expect(new Date(next_batch_at).toISOString()).toBe("2027-12-27T05:00:00.000Z");
    const MON_9 = new Date("2027-12-27T05:00:00Z");
    expect(await run(MON_9)).toBe(21); // all at once, one every 30 s
    const times = (await owner.pool.query(`SELECT scheduled_at FROM message ORDER BY scheduled_at`)).rows.map((r) => new Date(r.scheduled_at).getTime());
    expect(times[1] - times[0]).toBe(30_000);
    expect((await owner.pool.query(`SELECT status FROM campaign WHERE id=$1`, [c.id])).rows[0].status).toBe("done");
  });

  it("a drip campaign uses its own batch size and waits; past its end the rest is left out", async () => {
    const c = await createCampaign(admin, {
      name: "drip", templateId: tpl, numberId: promo, audience: { tags: ["vip"] },
      schedule: { mode: "drip", batchSize: 4, waitMin: 30, waitMax: 30, endAt: "2027-12-26T09:00:00Z" },
    });
    expect(await run(SUN_NOON)).toBe(4);
    const [{ next_batch_at }] = (await owner.pool.query(`SELECT next_batch_at FROM campaign WHERE id=$1`, [c.id])).rows;
    expect(new Date(next_batch_at).getTime()).toBe(SUN_NOON.getTime() + 4 * 20_000 + 30 * 60_000);
    expect(await run(new Date(next_batch_at))).toBe(4);
    expect(await run(new Date("2027-12-26T09:00:00Z"))).toBe(0);
    expect((await owner.pool.query(`SELECT status, sent, skipped FROM campaign WHERE id=$1`, [c.id])).rows[0]).toEqual({ status: "done", sent: 8, skipped: 13 });
    await expect(createCampaign(admin, { name: "bad", templateId: tpl, numberId: promo, audience: { contactQuery: "" }, startAt: new Date("2027-12-27T00:00:00Z"), schedule: { mode: "scheduled", endAt: "2027-12-26T00:00:00Z" } })).rejects.toThrow(/end must be after start/);
  });

  it("an audience of picked customers or of the customers page's filter", async () => {
    const ids = (await owner.pool.query(`SELECT id FROM contact ORDER BY phone LIMIT 3`)).rows.map((r) => r.id);
    expect(await previewAudience(admin, { contactIds: ids })).toBe(2); // the first one opted out
    expect(await previewAudience(admin, { contactQuery: "q=" + encodeURIComponent("عميل 1") })).toBe(11); // عميل 1, 10–19
    const c = await createCampaign(admin, { name: "picked", templateId: tpl, numberId: promo, audience: { contactIds: ids } });
    expect(c.total).toBe(2);
  });

  it("a draft can be edited, gets picked customers added, and launches", async () => {
    const d = await createCampaign(admin, { name: "مسودة", templateId: tpl, numberId: promo, audience: { tags: ["vip"] }, draft: true });
    expect((await listDrafts(admin)).map((x) => x.name)).toEqual(["مسودة"]);
    await expect(setCampaignStatus(admin, d.id, "running")).rejects.toThrow(/preview/);
    const [{ id: untagged }] = (await owner.pool.query(`SELECT id FROM contact WHERE name = 'عميل 24'`)).rows;
    expect(await addToDraft(admin, d.id, [untagged])).toMatchObject({ added: 1, total: 22 });
    const [{ audience }] = (await owner.pool.query(`SELECT audience FROM campaign WHERE id=$1`, [d.id])).rows;
    // Edited: a new text and only active customers, but the added one stays.
    const r = await updateDraft(admin, d.id, { name: "مسودة 2", numberId: promo, audience: { ...audience, activeDays: 1 }, bodyAr: "نص معدّل", schedule: { mode: "drip" } });
    expect(r.total).toBeGreaterThanOrEqual(1);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM campaign_recipient WHERE campaign_id=$1 AND contact_id=$2`, [d.id, untagged])).rows[0].n).toBe(1);
    await updateDraft(admin, d.id, { name: "مسودة 2", numberId: promo, audience: { ...audience, activeDays: 1 }, bodyAr: "نص معدّل", launch: true });
    expect((await owner.pool.query(`SELECT status, body_ar FROM campaign WHERE id=$1`, [d.id])).rows[0]).toEqual({ status: "running", body_ar: "نص معدّل" });
    await expect(updateDraft(admin, d.id, { name: "x", numberId: promo, audience: { contactQuery: "" }, bodyAr: "y" })).rejects.toThrow(/only a draft/);
  });

  it("a draft can start with no customers; picked ones are added later and it launches", async () => {
    const d = await createCampaign(admin, { name: "فارغة", templateId: tpl, numberId: promo, audience: { contactIds: [] }, draft: true });
    expect(d.total).toBe(0);
    await expect(createCampaign(admin, { name: "x", templateId: tpl, numberId: promo, audience: { contactIds: [] } })).rejects.toThrow(/no customers/);
    const ids = (await owner.pool.query(`SELECT id FROM contact WHERE dnd = false ORDER BY phone LIMIT 2`)).rows.map((r) => r.id);
    expect(await addToDraft(admin, d.id, ids)).toMatchObject({ added: 2, total: 2 });
    const [{ audience }] = (await owner.pool.query(`SELECT audience FROM campaign WHERE id=$1`, [d.id])).rows;
    expect((await updateDraft(admin, d.id, { name: "فارغة", numberId: promo, audience, bodyAr: "عرض", launch: true })).total).toBe(2);
  });

  it("pausing stops it; cancelling withdraws queued messages", async () => {
    const c = await createCampaign(admin, { name: "c", templateId: tpl, numberId: promo, audience: { contactQuery: "" } });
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
