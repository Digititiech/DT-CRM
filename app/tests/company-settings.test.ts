import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { withActor } from "../src/db/client";
import { getCompanySettings, saveSection, SettingsError, DEFAULTS, nextOpenAt, isOpenAt } from "../src/lib/settings/company";

const app = appDb();
const owner = ownerDb();
const admin = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
const agent = { kind: "user", userId: "ali", role: "agent", companyId: CO } as const;
const read = () => withActor(admin, (tx) => getCompanySettings(tx), app.db);

beforeEach(async () => {
  process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef";
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  for (const [id, role] of [["boss", "admin"], ["ali", "agent"]]) await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ($1,$1,$1||'@x.test',$2,$3)`, [id, role, CO]);
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("company settings", () => {
  it("defaults for a company with nothing saved", async () => {
    const s = await read();
    expect(s.region).toMatchObject({ timeZone: "Asia/Dubai", currency: "AED" });
    expect(s.customers).toMatchObject({ archiveDays: 90, autoArchive: true, duplicateRule: "phone" });
    expect(s.rating.goodRating).toBe(4);
    expect(s.campaigns.batchSize).toBe(10);
    expect(s.mail).toMatchObject({ mode: "platform", hasPassword: false });
  });

  it("saving one section keeps the others", async () => {
    await saveSection(admin, "rating", { reviewLink: "https://g.page/r/x", goodRating: 5, lowRatingAlertUsers: ["boss"] });
    await saveSection(admin, "customers", { ...DEFAULTS.customers, archiveDays: 30 });
    const s = await read();
    expect(s.rating).toEqual({ reviewLink: "https://g.page/r/x", goodRating: 5, lowRatingAlertUsers: ["boss"] });
    expect(s.customers.archiveDays).toBe(30);
  });

  it("rejects bad values with the field name", async () => {
    await expect(saveSection(admin, "customers", { ...DEFAULTS.customers, archiveDays: 0 })).rejects.toMatchObject({ field: "archiveDays" });
    await expect(saveSection(admin, "rating", { ...DEFAULTS.rating, reviewLink: "http://x" })).rejects.toMatchObject({ field: "reviewLink" });
    const wh = { ...DEFAULTS.region.workingHours, sat: { open: true, from: "25:00", to: "26:00" } };
    await expect(saveSection(admin, "region", { ...DEFAULTS.region, workingHours: wh })).rejects.toMatchObject({ field: "workingHours" });
    await expect(saveSection(admin, "company", { ...DEFAULTS.company, trn: "123" })).rejects.toBeInstanceOf(SettingsError);
  });

  it("only company admins save", async () => {
    await expect(saveSection(agent, "rating", DEFAULTS.rating)).rejects.toThrow();
  });

  it("older keys are read and kept in step", async () => {
    await owner.pool.query(`INSERT INTO setting (company_id, key, value) VALUES ($1,'default_assignee_user_id','"ali"')`, [CO]);
    expect((await read()).customers.defaultAssignee).toBe("ali");
    await saveSection(admin, "customers", { ...DEFAULTS.customers, defaultAssignee: "boss", duplicateRule: "both" });
    const rows = (await owner.pool.query(`SELECT key, value FROM setting WHERE key IN ('default_assignee_user_id','contacts.duplicate_rule') ORDER BY key`)).rows;
    expect(rows).toEqual([{ key: "contacts.duplicate_rule", value: "both" }, { key: "default_assignee_user_id", value: "boss" }]);
  });

  it("the mail password is sealed and never read back", async () => {
    await saveSection(admin, "mail", { mode: "own", host: "smtp.x.test", port: 587, user: "u", from: "a@x.test", password: "abcd efgh" });
    const raw = (await owner.pool.query(`SELECT value FROM setting WHERE key='settings.mail.password'`)).rows[0].value;
    expect(JSON.stringify(raw)).not.toContain("abcd");
    const s = await read();
    expect(s.mail).toMatchObject({ hasPassword: true, host: "smtp.x.test" });
    expect(s.mail).not.toHaveProperty("password");
  });

  it("mail: own once a server is saved, platform again when it is removed; Gmail fills the server", async () => {
    await saveSection(admin, "mail", { provider: "gmail", host: "", port: 1, user: "office@gmail.com", from: "", password: "app pass" });
    let m = (await read()).mail;
    expect(m).toMatchObject({ mode: "own", host: "smtp.gmail.com", port: 465, hasPassword: true });
    await expect(saveSection(admin, "mail", { provider: "gmail", host: "", port: 465, user: "not-an-email", from: "" })).rejects.toThrow(/invalid email/);
    await saveSection(admin, "mail", { provider: "smtp", host: "", port: 587, user: "", from: "" });
    m = (await read()).mail;
    expect(m).toMatchObject({ mode: "platform", hasPassword: false, user: "" });
    await expect(saveSection(admin, "mail", { provider: "smtp", host: "smtp.x.test", port: 587, user: "u", from: "" })).rejects.toThrow(/password is required/);
  });
});

describe("working hours", () => {
  const h = DEFAULTS.region.workingHours; // 08–20, Friday closed
  it("Thursday 23:00 Dubai waits until Saturday 08:00", () => {
    const thu = new Date("2026-12-24T19:00:00Z"); // 23:00 in Dubai, Thursday
    expect(isOpenAt(h, "Asia/Dubai", thu)).toBe(false);
    expect(nextOpenAt(h, "Asia/Dubai", thu).toISOString()).toBe("2026-12-26T04:00:00.000Z");
  });
  it("inside hours nothing changes; early morning waits for today's opening", () => {
    const noon = new Date("2026-12-27T08:00:00Z"); // Sunday 12:00
    expect(nextOpenAt(h, "Asia/Dubai", noon)).toBe(noon);
    expect(nextOpenAt(h, "Asia/Dubai", new Date("2026-12-27T02:30:00Z")).toISOString()).toBe("2026-12-27T04:00:00.000Z");
  });
});

describe("settings drive the rest of the program", () => {
  it("templates show the company phone and Google link", async () => {
    const { render } = await import("../src/lib/templates/render");
    expect(render("{{company.phone}} {{company.review_link}}", { company: { phone: "02 555 1234", reviewLink: "https://g.page/r/x" } })).toBe("02 555 1234 https://g.page/r/x");
  });

  it("a new customer from WhatsApp alerts the chosen people", async () => {
    const { ingestEvent } = await import("../src/lib/inbox/ingest");
    const { withSystem } = await import("../src/db/client");
    await saveSection(admin, "customers", { ...DEFAULTS.customers, intakeAlertUsers: ["boss"] });
    await owner.pool.query(`INSERT INTO whatsapp_number (company_id, phone, label, type, device_id, status) VALUES ($1,'971500000009','CS','customer_service','d9','connected')`, [CO]);
    await withSystem(CO, (tx) => ingestEvent(tx, { type: "message", deviceId: "d9", devicePhone: null, externalId: "x1", contactPhone: "971501230000", contactName: "سعيد", fromMe: false, at: new Date(), body: "مرحبا", media: null }), app.db);
    const n = (await owner.pool.query(`SELECT user_id, kind FROM notification WHERE kind='contact_new'`)).rows;
    expect(n).toEqual([{ user_id: "boss", kind: "contact_new" }]);
  });

  it("automated sends wait for working hours, and the rating rule uses the threshold", async () => {
    const { processAutomations } = await import("../src/lib/automation/engine");
    await owner.pool.query(`INSERT INTO whatsapp_number (company_id, phone, label, type, status) VALUES ($1,'971500000009','CS','customer_service','connected')`, [CO]);
    const [{ id: c }] = (await owner.pool.query(`INSERT INTO contact (company_id, phone, name) VALUES ($1,'971501112222','مريم') RETURNING id`, [CO])).rows;
    await saveSection(admin, "rating", { ...DEFAULTS.rating, goodRating: 5 });
    await owner.pool.query(
      `INSERT INTO automation_rule (company_id, name, trigger, conditions, actions, else_actions, active) VALUES ($1,'r','form.submitted',$2,$3,$4,true)`,
      [CO, JSON.stringify([{ field: "form.score", op: "gte", value: "setting:goodRating" }]), JSON.stringify([{ type: "send_text", text: "good" }]), JSON.stringify([{ type: "send_text", text: "low" }])],
    );
    const thursdayNight = new Date("2026-12-24T19:00:00Z"); // 23:00 Dubai; Friday closed by default
    await owner.pool.query(`INSERT INTO automation_job (company_id, event, payload, run_at) VALUES ($1,'form.submitted',$2,$3)`, [CO, JSON.stringify({ contactId: c, answers: { score: 4 } }), thursdayNight]);
    await processAutomations(CO, app.db, { now: () => thursdayNight, random: () => 0.5, baseUrl: "https://x" });
    const [m] = (await owner.pool.query(`SELECT body, scheduled_at FROM message WHERE status='scheduled'`)).rows;
    expect(m.body).toBe("low"); // 4 is below the company's threshold of 5
    expect(new Date(m.scheduled_at).toISOString()).toBe("2026-12-26T04:00:00.000Z"); // Saturday 08:00 Dubai
  });
});

describe("template attachments", () => {
  it("an automated template with a PDF queues a document with the text as caption", async () => {
    const { processAutomations } = await import("../src/lib/automation/engine");
    await owner.pool.query(`INSERT INTO whatsapp_number (company_id, phone, label, type, status) VALUES ($1,'971500000009','CS','customer_service','connected')`, [CO]);
    const [{ id: c }] = (await owner.pool.query(`INSERT INTO contact (company_id, phone, name) VALUES ($1,'971501112233','سارة') RETURNING id`, [CO])).rows;
    const [{ id: tpl }] = (await owner.pool.query(`INSERT INTO message_template (company_id, name, body_ar, attachment_path, attachment_mime, attachment_name) VALUES ($1,'عقد','مرفق العقد يا {{contact.first_name}}','2026-12-25/x.pdf','application/pdf','عقد.pdf') RETURNING id`, [CO])).rows;
    await owner.pool.query(`INSERT INTO automation_rule (company_id, name, trigger, actions, active) VALUES ($1,'r','contact.created',$2,true)`, [CO, JSON.stringify([{ type: "send_template", templateId: tpl }])]);
    const noon = new Date("2026-12-27T08:00:00Z");
    await owner.pool.query(`INSERT INTO automation_job (company_id, event, payload, run_at) VALUES ($1,'contact.created',$2,$3)`, [CO, JSON.stringify({ contactId: c }), noon]);
    await processAutomations(CO, app.db, { now: () => noon, random: () => 0, baseUrl: "https://x" });
    const [m] = (await owner.pool.query(`SELECT kind, body, media_path, media_mime FROM message WHERE status='scheduled'`)).rows;
    expect(m).toEqual({ kind: "document", body: "مرفق العقد يا سارة", media_path: "file:2026-12-25/x.pdf", media_mime: "application/pdf" });
  });
});
