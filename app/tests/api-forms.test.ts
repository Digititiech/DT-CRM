import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { appDb, ownerDb, resetData, CO, OTHER_CO } from "./helpers";
import { seedDefaults } from "../src/db/seed-defaults";
import { createApiKey } from "../src/lib/integrations/service";
import { API_SCOPES, ENDPOINTS } from "../src/lib/integrations/reference";
import { submitForm } from "../src/lib/forms/service";
import * as fields from "../src/app/api/v1/fields/route";
import * as fieldOne from "../src/app/api/v1/fields/[key]/route";
import * as forms from "../src/app/api/v1/forms/route";
import * as formOne from "../src/app/api/v1/forms/[id]/route";
import * as subs from "../src/app/api/v1/forms/[id]/submissions/route";
import * as link from "../src/app/api/v1/forms/[id]/personal-link/route";

const app = appDb(), owner = ownerDb();
const q = async (sql: string, p: unknown[] = []) => (await owner.pool.query(sql, p)).rows;
type H = (r: Request, c: { params: Promise<Record<string, string>> }) => Promise<Response>;
const call = async (h: H, method: string, token: string, body?: unknown, params: Record<string, string> = {}, qs = "") => {
  const r = await h(new Request(`https://x.test/api/v1/x${qs}`, { method, headers: { authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined }), { params: Promise.resolve(params) });
  return { status: r.status, json: await r.json() };
};
const admin = (companyId: string) => ({ kind: "user" as const, userId: companyId === CO ? "adm1" : "adm2", role: "admin" as const, companyId });
const send = (url: string, v: Record<string, string | string[]>) => {
  const [, , company, form] = new URL(url).pathname.split("/");
  const d = new FormData();
  for (const [k, x] of Object.entries(v)) for (const y of [x].flat()) d.append(k === "c" ? k : `q_${k}`, y);
  return submitForm(company, form, d, app.db);
};
const PHONE = { key: "phone", label: "الهاتف", type: "phone", required: true };
let full: string;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  process.env.BETTER_AUTH_SECRET ??= "test-secret-for-api-only";
  process.env.BETTER_AUTH_URL = "https://crm.test";
  await resetData(owner.pool);
  for (const [c, id] of [[CO, "adm1"], [OTHER_CO, "adm2"]]) {
    await seedDefaults(owner.pool, c);
    await q(`INSERT INTO "user" (id, name, email, role, company_id, email_verified) VALUES ($1,$1,$1||'@co.test','admin',$2,true)`, [id, c]);
  }
  full = await createApiKey(admin(CO), { name: "all", scopes: [...API_SCOPES] });
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("API: forms", () => {
  it("one form on its own and one for a workflow: both keep submissions and fire the event, only the second opens a card", async () => {
    const wf = (await q(`SELECT key, fields FROM work_item_type WHERE company_id=$1 ORDER BY position LIMIT 1`, [CO]))[0];
    const alone = await call(forms.POST, "POST", full, { name: "Contact us", fields: [{ key: "name", label: "الاسم" }, PHONE, { key: "note", label: "رسالتك", type: "textarea", maps_to: "none" }], thank_you_message: "وصلت" });
    expect(alone.status).toBe(201);
    expect(alone.json.data).toMatchObject({ workflow_key: null, slug: "contact-us", active: true, thank_you_message_ar: "وصلت", thank_you_message_en: "وصلت", fields: [{ key: "name", maps_to: "contact.name", type: "text" }, { key: "phone", maps_to: "contact.phone", required: true }, { key: "note", type: "textarea", maps_to: "none" }] });
    expect(alone.json.data.url).toMatch(/^https:\/\/crm\.test\/f\/[^/]+\/contact-us$/);
    expect(alone.json.data.embed_code).toContain(alone.json.data.embed_url);
    const linked = await call(forms.POST, "POST", full, { name: "طلب", workflow_key: wf.key, fields: [PHONE] });
    expect(linked.json.data.workflow_key).toBe(wf.key);
    expect((await call(formOne.GET, "GET", full, undefined, { id: linked.json.data.id })).json.data).toEqual(linked.json.data);

    const a = await send(alone.json.data.url, { name: "سعاد", phone: "0501112233", note: "مرحبا" });
    const b = await send(linked.json.data.url, { phone: "0501112244" });
    expect(a).toMatchObject({ workItemId: null, thanks: { ar: "وصلت" } });
    expect(b.workItemId).toBeTruthy();
    expect(await q(`SELECT id FROM work_item WHERE company_id=$1`, [CO])).toEqual([{ id: b.workItemId }]);
    const events = await q(`SELECT payload FROM automation_job WHERE company_id=$1 AND event='form.submitted' ORDER BY created_at`, [CO]);
    expect(events.map((e) => [e.payload.formId, e.payload.workItemId])).toEqual([[alone.json.data.id, null], [linked.json.data.id, b.workItemId]]);
    const got = (await call(subs.GET, "GET", full, undefined, { id: alone.json.data.id })).json.data;
    expect(got.items).toMatchObject([{ contact_id: a.contactId, card_ref: null, answers: { name: "سعاد", note: "مرحبا" } }]);
    expect((await call(subs.GET, "GET", full, undefined, { id: alone.json.data.id }, "?since=2099-01-01")).json.data.items).toEqual([]);
  });

  it("a key without the permission gets 403, and reading forms is not reading answers", async () => {
    const reader = await createApiKey(admin(CO), { name: "r", scopes: ["forms:read", "fields:read"] });
    const f = (await call(forms.POST, "POST", full, { name: "x", fields: [PHONE] })).json.data;
    for (const r of [await call(forms.POST, "POST", reader, { name: "y", fields: [PHONE] }), await call(formOne.PATCH, "PATCH", reader, { active: false }, { id: f.id }), await call(fields.POST, "POST", reader, { key: "a", label: "a" }), await call(subs.GET, "GET", reader, undefined, { id: f.id }), await call(link.POST, "POST", reader, { phone: "+971501112233" }, { id: f.id })]) {
      expect(r.status).toBe(403);
      expect(r.json.error.code).toBe("forbidden");
    }
    expect((await call(formOne.GET, "GET", reader, undefined, { id: f.id })).status).toBe(200);
  });

  it("companies never meet: another company's key finds nothing, and the same names live side by side", async () => {
    const other = await createApiKey(admin(OTHER_CO), { name: "o", scopes: [...API_SCOPES] });
    const f = (await call(forms.POST, "POST", full, { name: "Same", fields: [PHONE] })).json.data;
    for (const r of [await call(formOne.GET, "GET", other, undefined, { id: f.id }), await call(formOne.PATCH, "PATCH", other, { name: "mine" }, { id: f.id }), await call(subs.GET, "GET", other, undefined, { id: f.id })]) expect(r.status).toBe(404);
    expect((await call(forms.POST, "POST", other, { name: "Same", fields: [PHONE] })).json.data.slug).toBe("same");
    await call(fields.POST, "POST", full, { key: "only_here", label: "x" });
    expect((await call(fields.GET, "GET", other)).json.data.items.map((x: { key: string }) => x.key)).not.toContain("only_here");
    expect((await call(forms.POST, "POST", other, { name: "z", fields: [PHONE, { key: "only_here", label: "x" }] })).status).toBe(422);
  });

  it("a wrong request is refused with what is needed, and leaves nothing behind", async () => {
    const no = async (b: object, code: string, says: RegExp) => {
      const r = await call(forms.POST, "POST", full, b);
      expect([r.status, r.json.error.code], JSON.stringify(r.json)).toEqual([422, code]);
      expect(r.json.error.message).toMatch(says);
    };
    await no({ fields: [PHONE] }, "invalid", /name is required/);
    await no({ name: "x" }, "invalid", /fields is required/);
    await no({ name: "x", fields: [{ key: "name", label: "n" }] }, "phone_required", /phone question/);
    await no({ name: "x", workflow_key: "nope", fields: [PHONE] }, "unknown_workflow", /use one of: \w+/);
    await no({ name: "x", fields: [PHONE, { key: "shoe", label: "s" }, { key: "hat", label: "h" }] }, "unknown_field", /shoe, hat.*create_missing_fields/);
    await no({ name: "x", fields: [PHONE, { key: "a", label: "a", type: "colour", maps_to: "none" }] }, "invalid", /fields\[1\]\.type must be one of/);
    await no({ name: "x", fields: [PHONE, { key: "a", label: "a", type: "select", maps_to: "none" }] }, "invalid", /options/);
    await no({ name: "x", fields: [PHONE, { key: "a", maps_to: "none" }] }, "invalid", /label is required/);
    await no({ name: "x", fields: [PHONE, PHONE] }, "invalid", /twice/);
    await no({ name: "x", fields: [PHONE, { key: "a", label: "a", maps_to: "item.title" }] }, "invalid", /needs workflow_key/);
    // The new field is made in the same step as the form, so a form that fails takes it back.
    await no({ name: "x", create_missing_fields: true, duplicate_rule: "never", fields: [PHONE, { key: "shoe", label: "s" }] }, "invalid", /duplicate_rule/);
    expect((await call(fields.GET, "GET", full)).json.data.items.map((x: { key: string }) => x.key)).not.toContain("shoe");
    expect((await call(forms.GET, "GET", full)).json.data.items).toEqual([]);
  });

  it("a change touches only what is sent, keeps the link, and can close the form", async () => {
    const f = (await call(forms.POST, "POST", full, { name: "Visit", title_ar: "زيارة", title_en: "Visit us", fields: [PHONE], tag: "web" })).json.data;
    const p = (await call(formOne.PATCH, "PATCH", full, { name: "Visits", title_en: "Come over" }, { id: f.id })).json.data;
    expect(p).toMatchObject({ name: "Visits", slug: "visit", url: f.url, title_ar: "زيارة", title_en: "Come over", tag: "web", fields: f.fields, thank_you_message_ar: f.thank_you_message_ar });
    await call(formOne.PATCH, "PATCH", full, { active: false }, { id: f.id });
    await expect(send(f.url, { phone: "0501112233" })).rejects.toThrow(/not found/);
    expect((await call(forms.POST, "POST", full, { name: "visit", fields: [PHONE] })).json.data.slug).toBe("visit-2");
    expect((await call(forms.POST, "POST", full, { name: "v", slug: "visit", fields: [PHONE] })).json.error.code).toBe("exists");
  });

  it("a personal link answers for its customer, and a form's own duplicate rule wins over the company's", async () => {
    const f = (await call(forms.POST, "POST", full, { name: "Update", fields: [PHONE, { key: "email", label: "البريد", type: "email" }] })).json.data;
    const first = await send(f.url, { phone: "0501112233", email: "a@b.co" });
    const l = (await call(link.POST, "POST", full, { phone: "+971501112233" }, { id: f.id })).json.data;
    expect((await send(l.url, { phone: "0509999999", c: new URL(l.url).searchParams.get("c")! })).contactId).toBe(first.contactId);
    expect((await send(f.url, { phone: "0508888888", email: "A@b.co" })).contactId).not.toBe(first.contactId);
    await call(formOne.PATCH, "PATCH", full, { duplicate_rule: "both" }, { id: f.id });
    const again = await send(f.url, { phone: "0507777777", email: "a@b.co" });
    expect(again.created).toBe(false);
  });
});

describe("API: customer fields", () => {
  it("make a field, use it in a form, and the answer is on the customer", async () => {
    const made = await call(fields.POST, "POST", full, { key: "area", label_ar: "المنطقة", label_en: "Area", type: "select", options: ["أبوظبي", { value: "dxb", label_ar: "دبي", label_en: "Dubai" }], order: 1 });
    expect(made.status).toBe(201);
    expect(made.json.data).toMatchObject({ key: "area", type: "select", order: 1, options: [{ value: "أبوظبي" }, { value: "dxb", labelEn: "Dubai" }] });
    expect((await call(fields.GET, "GET", full)).json.data.items[0].key).toBe("area");
    // Label, type and choices come from the field when the form leaves them out.
    const f = (await call(forms.POST, "POST", full, { name: "Area", fields: [PHONE, { key: "area" }] })).json.data;
    expect(f.fields[1]).toMatchObject({ label_ar: "المنطقة", type: "select", maps_to: "contact.custom.area" });
    const r = await send(f.url, { phone: "0501112233", area: "dxb" });
    expect((await q(`SELECT custom FROM contact WHERE id=$1`, [r.contactId]))[0].custom).toEqual({ area: "dxb" });
    expect((await call(forms.POST, "POST", full, { name: "Bad", fields: [PHONE, { key: "area", options: ["الشارقة"] }] })).json.error.message).toMatch(/الشارقة.*not a choice/);
  });

  it("change its name and choices; its key and type stay, and so do customers' values", async () => {
    await call(fields.POST, "POST", full, { key: "size", label: "Size", type: "select", options: ["S", "M"] });
    const p = await call(fieldOne.PATCH, "PATCH", full, { label_ar: "المقاس", options: ["S", "M", "L"] }, { key: "size" });
    expect(p.json.data).toMatchObject({ key: "size", label_ar: "المقاس", label_en: "Size", options: [{ value: "S" }, { value: "M" }, { value: "L" }] });
    expect((await call(fieldOne.PATCH, "PATCH", full, { type: "text" }, { key: "size" })).status).toBe(422);
    expect((await call(fieldOne.PATCH, "PATCH", full, { label: "x" }, { key: "nope" })).status).toBe(404);
    for (const [b, code] of [[{ key: "size", label: "x" }, "exists"], [{ key: "Bad Key", label: "x" }, "invalid"], [{ key: "phone", label: "x" }, "invalid"], [{ key: "ok" }, "invalid"], [{ key: "ok", label: "x", type: "select" }, "invalid"]] as const) {
      const r = await call(fields.POST, "POST", full, b);
      expect([r.status, r.json.error.code]).toEqual([422, code]);
    }
  });

  it("missing fields are made only when asked for; a checkbox keeps every tick", async () => {
    const f = (await call(forms.POST, "POST", full, { name: "Shop", create_missing_fields: true, fields: [PHONE, { key: "services", label: "الخدمات", type: "checkbox", options: ["تركيب", "توصيل"], required: true }, { key: "agree", label: "أوافق", type: "checkbox" }] })).json.data;
    expect(f.fields.map((x: { type: string }) => x.type)).toEqual(["phone", "checkbox", "checkbox"]);
    expect((await call(fields.GET, "GET", full)).json.data.items.map((x: { key: string }) => x.key)).toEqual(expect.arrayContaining(["services", "agree"]));
    await expect(send(f.url, { phone: "0501112233" })).rejects.toMatchObject({ field: "services" });
    await expect(send(f.url, { phone: "0501112233", services: ["سفر"] })).rejects.toMatchObject({ field: "services" });
    const r = await send(f.url, { phone: "0501112233", services: ["تركيب", "توصيل"], agree: "yes" });
    expect((await q(`SELECT custom FROM contact WHERE id=$1`, [r.contactId]))[0].custom).toEqual({ services: ["تركيب", "توصيل"], agree: ["yes"] });
  });

  it("fields sent at the same moment are all kept", async () => {
    const keys = Array.from({ length: 6 }, (_, i) => `k${i}`);
    await Promise.all(keys.map((key) => call(fields.POST, "POST", full, { key, label: key })));
    expect((await call(fields.GET, "GET", full)).json.data.items.map((x: { key: string }) => x.key)).toEqual(expect.arrayContaining(keys));
  });
});

it("a database error is not shown to the caller", async () => {
  const { api } = await import("../src/lib/integrations/api");
  const { sql } = await import("drizzle-orm");
  const r = await call(api("forms:read", ({ tx }) => tx.execute(sql`SELECT secret_column FROM form`)), "GET", full);
  expect([r.status, r.json.error.code]).toEqual([500, "server_error"]);
  expect(JSON.stringify(r.json)).not.toMatch(/secret_column|SELECT/i);
});

it("the reference's own examples work", async () => {
  const of = (m: string, p: string) => ENDPOINTS.flatMap((g) => g.endpoints).find((e) => e.method === m && e.path === p)!;
  expect((await call(fields.POST, "POST", full, JSON.parse(of("POST", "/fields").example!))).status).toBe(201);
  const r = await call(forms.POST, "POST", full, { ...JSON.parse(of("POST", "/forms").example!), create_missing_fields: true });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  expect(Object.keys(r.json.data)).toEqual(expect.arrayContaining(Object.keys(JSON.parse(of("POST", "/forms").response!).data)));
});
