import { describe, it, expect, afterAll, beforeEach, beforeAll } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { seedDefaults } from "../src/db/seed-defaults";
import { publicForm, saveForm, submitForm, FormError } from "../src/lib/forms/service";
import { toInternational } from "../src/lib/forms/phone";
import { contactToken } from "../src/lib/templates/render";
import { getPool } from "../src/db/client";
import { createWorkItem, getWorkItem } from "../src/lib/work/service";
import { dmyToIso, isoToDmy } from "../src/lib/dmy";

const app = appDb();
const owner = ownerDb();
const mgr = { kind: "user", userId: "mgr", role: "manager", companyId: CO } as const;
const agent = { kind: "user", userId: "ali", role: "agent", companyId: CO } as const;
let slug: string;

const fd = (v: Record<string, string>) => {
  const f = new FormData();
  for (const [k, x] of Object.entries(v)) f.set(k, x);
  return f;
};

beforeAll(() => {
  process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef";
  process.env.DATABASE_URL = app.pool.options.connectionString;
  process.env.FILES_DIR = "/tmp/dtcrm-test-files";
});
beforeEach(async () => {
  await resetData(owner.pool);
  await seedDefaults(owner.pool, CO, "ghl");
  [{ slug }] = (await owner.pool.query(`SELECT slug FROM company WHERE id=$1`, [CO])).rows;
  for (const [id, role] of [["ali", "agent"], ["mgr", "manager"]])
    await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ($1,$1,$1||'@x.test',$2,$3)`, [id, role, CO]);
  await owner.pool.query(`INSERT INTO setting (company_id, key, value) VALUES ($1,'default_assignee_user_id','"ali"')`, [CO]);
  await saveForm(mgr, null, {
    name: "VIP request",
    slug: "vip",
    titleAr: "طلب VIP",
    titleEn: "VIP",
    createTypeKey: "vip_request",
    tag: "vip",
    fields: [
      { key: "name", labelAr: "الاسم", labelEn: "Name", type: "text", required: true, mapsTo: "contact.name" },
      { key: "phone", labelAr: "الهاتف", labelEn: "Phone", type: "phone", required: true, mapsTo: "contact.phone" },
      { key: "score", labelAr: "التقييم", labelEn: "Rating", type: "rating", mapsTo: "none" },
    ],
  });
});
afterAll(async () => {
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("phones", () => {
  it("reads UAE numbers the way people type them", () => {
    expect(toInternational("050 123 4567")).toBe("971501234567");
    expect(toInternational("+971 50 123 4567")).toBe("971501234567");
    expect(toInternational("00971501234567")).toBe("971501234567");
    expect(toInternational("12")).toBeNull();
  });
});

describe("public forms", () => {
  it("agents can't create forms", async () => {
    await expect(saveForm(agent, null, { name: "x", titleAr: "", titleEn: "", fields: [{ key: "p", labelAr: "p", labelEn: "p", type: "phone", mapsTo: "contact.phone" }] })).rejects.toThrow();
  });

  it("a new customer is created with the default owner, a request, the tag and an event", async () => {
    const r = await submitForm(slug, "vip", fd({ q_name: "مريم", q_phone: "050 111 2222", q_score: "5" }), app.db);
    expect(r.created).toBe(true);
    const c = (await owner.pool.query(`SELECT phone, name, owner_user_id, source, consent->>'source' AS consent FROM contact`)).rows[0];
    expect(c).toEqual({ phone: "971501112222", name: "مريم", owner_user_id: "ali", source: "form:vip", consent: "VIP request" });
    expect((await owner.pool.query(`SELECT assignee_user_id FROM work_item`)).rows).toEqual([{ assignee_user_id: "ali" }]);
    expect((await owner.pool.query(`SELECT t.name FROM contact_tag ct JOIN tag t ON t.id = ct.tag_id`)).rows).toEqual([{ name: "vip" }]);
    const ev = (await owner.pool.query(`SELECT event, payload->'answers'->>'score' AS score FROM automation_job ORDER BY created_at`)).rows;
    expect(ev.map((e) => e.event)).toEqual(["contact.created", "item.created", "form.submitted"]);
    expect(ev[2].score).toBe("5");
  });

  it("each form can build its own card title from its answers; empty falls back to the workflow's", async () => {
    await owner.pool.query(`UPDATE work_item_type SET rules = rules || '{"titleTemplate":"{name} | {date}"}' WHERE key='vip_request'`);
    await submitForm(slug, "vip", fd({ q_name: "مريم", q_phone: "050 111 2222", q_score: "4" }), app.db);
    expect((await owner.pool.query(`SELECT title FROM work_item`)).rows[0].title).toMatch(/^مريم \| \d\d\/\d\d\/\d{4}$/);
    await owner.pool.query(`UPDATE form SET card_title_template = '{phone} | {answer.score}' WHERE slug='vip'`);
    await submitForm(slug, "vip", fd({ q_name: "سارة", q_phone: "050 333 4444", q_score: "5" }), app.db);
    const titles = (await owner.pool.query(`SELECT title FROM work_item ORDER BY created_at`)).rows.map((r) => r.title);
    expect(titles[1]).toBe("0503334444 | 5");
  });

  it("the same phone attaches to the existing customer and keeps their name and owner", async () => {
    await owner.pool.query(`INSERT INTO contact (company_id, phone, name, owner_user_id) VALUES ($1,'971501112222','Old Name','mgr')`, [CO]);
    const r = await submitForm(slug, "vip", fd({ q_name: "New Name", q_phone: "+971501112222" }), app.db);
    expect(r.created).toBe(false);
    expect((await owner.pool.query(`SELECT name, owner_user_id FROM contact`)).rows).toEqual([{ name: "Old Name", owner_user_id: "mgr" }]);
  });

  it("a personal link attaches to that customer even with another phone", async () => {
    const [c] = (await owner.pool.query(`INSERT INTO contact (company_id, phone, name) VALUES ($1,'971509999999','Linked') RETURNING id`, [CO])).rows;
    const r = await submitForm(slug, "vip", fd({ q_name: "x", q_phone: "0501234567", c: contactToken(c.id) }), app.db);
    expect(r.contactId).toBe(c.id);
  });

  it("validates, and silently rejects bots", async () => {
    await expect(submitForm(slug, "vip", fd({ q_phone: "0501112222" }), app.db)).rejects.toMatchObject({ field: "name", message: "required" });
    await expect(submitForm(slug, "vip", fd({ q_name: "a", q_phone: "12" }), app.db)).rejects.toMatchObject({ field: "phone" });
    await expect(submitForm(slug, "vip", fd({ q_name: "a", q_phone: "0501112222", q_score: "9" }), app.db)).rejects.toBeInstanceOf(FormError);
    await expect(submitForm(slug, "vip", fd({ q_name: "a", q_phone: "0501112222", website: "spam" }), app.db)).rejects.toThrow(/rejected/);
    await expect(submitForm(slug, "nope", fd({}), app.db)).rejects.toThrow(/not found/);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM contact`)).rows[0].n).toBe(0);
  });
});

describe("company status", () => {
  it("forms open for paying and trial companies, and for no others", async () => {
    for (const [status, open] of [["active", true], ["trial", true], ["paused", false], ["suspended", false], ["cancelled", false], ["archived", false]] as const) {
      await owner.pool.query(`UPDATE company SET status = $1 WHERE id = $2`, [status, CO]);
      expect(!!(await publicForm(slug, "vip", app.db)), status).toBe(open);
    }
  });
});

describe("who created a card", () => {
  const send = (via?: Parameters<typeof submitForm>[4]) => submitForm(slug, "vip", fd({ q_name: "Sara", q_phone: "0501112233" }), app.db, via);
  const card = async (id: string | null) => (await owner.pool.query(`SELECT source, created_by_user_id AS uid, created_by_name AS name FROM work_item WHERE id = $1`, [id])).rows[0];
  it("a form opened inside carries the employee; a link or a website form does not", async () => {
    const a = await send({ kind: "staff", userId: "ali", name: "ali" });
    expect(await card(a.workItemId)).toEqual({ source: "form_staff", uid: "ali", name: "ali" });
    expect(await getWorkItem(mgr, a.workItemId!)).toMatchObject({ formName: "VIP request" });
    expect(await card((await send()).workItemId)).toEqual({ source: "form_link", uid: null, name: null });
    expect(await card((await send({ kind: "embed" })).workItemId)).toEqual({ source: "form_embed", uid: null, name: null });
  });
  it("a card made by hand carries its maker, and the name stays when the employee is deleted", async () => {
    const { contactId } = await send();
    const w = await createWorkItem(mgr, { typeKey: "vip_request", contactId });
    expect(await card(w.id)).toEqual({ source: "staff", uid: "mgr", name: "mgr" });
    await owner.pool.query(`DELETE FROM "user" WHERE id = 'mgr'`);
    expect(await card(w.id)).toEqual({ source: "staff", uid: null, name: "mgr" });
  });
});

describe("dates as dd/mm/yyyy", () => {
  it("reads what people type and refuses days that do not exist", () => {
    expect(isoToDmy("2026-12-05")).toBe("05/12/2026");
    for (const x of ["05/12/2026", "5/12/2026", "05-12-2026", "05122026", "٠٥/١٢/٢٠٢٦"]) expect(dmyToIso(x), x).toBe("2026-12-05");
    for (const x of ["31/02/2026", "12/2026", "2026", "13/13/2026", ""]) expect(dmyToIso(x), x).toBeNull();
  });
});
