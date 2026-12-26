import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO, OTHER_CO } from "./helpers";
import { createApiKey, revokeApiKey, authenticateApiKey, assertPublicUrl, createWebhook, queueWebhooks, deliverWebhooks, setWebhookFetchForTests, signature, requestIntegration, integrationDemand, listWebhooks } from "../src/lib/integrations/service";
import { GET as contactsGet, POST as contactsPost } from "../src/app/api/v1/contacts/route";
import { POST as cardsPost } from "../src/app/api/v1/cards/route";
import { PATCH as cardPatch } from "../src/app/api/v1/cards/[ref]/route";
import { POST as msgPost } from "../src/app/api/v1/messages/route";
import { withSystem } from "../src/db/client";

const app = appDb();
const owner = ownerDb();
const q = async (sql: string, p: unknown[] = []) => (await owner.pool.query(sql, p)).rows;
const adminOf = (companyId: string, userId: string) => ({ kind: "user" as const, userId, role: "admin" as const, companyId });
const agentOf = (companyId: string, userId: string) => ({ kind: "user" as const, userId, role: "agent" as const, companyId });
const call = (h: (r: Request, c: { params: Promise<Record<string, string>> }) => Promise<Response>, method: string, token: string, path: string, body?: unknown, params: Record<string, string> = {}) =>
  h(new Request(`https://x.test/api/v1${path}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), { params: Promise.resolve(params) });

let A: string;
beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  process.env.BETTER_AUTH_SECRET ??= "test-secret-for-integrations-only";
  await resetData(owner.pool);
  await q(`DELETE FROM api_key; DELETE FROM webhook_endpoint; DELETE FROM integration_request`);
  await q(`INSERT INTO "user" (id, name, email, role, company_id, email_verified) VALUES ('adm1','Admin','adm@co.test','admin',$1,true), ('ag1','Agent','ag@co.test','agent',$1,true) ON CONFLICT DO NOTHING`, [CO]);
  A = "adm1";
});
afterAll(async () => {
  setWebhookFetchForTests(null);
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("integrations", () => {
  it("API keys: admins only, shown once, hashed, scoped, revocable, never cross-company", async () => {
    await expect(createApiKey(agentOf(CO, "ag1"), { name: "x", scopes: ["contacts:read"] })).rejects.toThrow(/admins/);
    const token = await createApiKey(adminOf(CO, A), { name: "Website", scopes: ["contacts:read", "contacts:write", "cards:write"] });
    expect(token).toMatch(/^dtk_/);
    const [row] = await q(`SELECT hash, prefix FROM api_key WHERE company_id=$1`, [CO]);
    expect(row.hash).not.toContain(token);
    expect((await authenticateApiKey(token, app.db))?.companyId).toBe(CO);
    // create, then update by the same phone; tags added; event queued for automations/webhooks
    let r = await call(contactsPost, "POST", token, "/contacts", { phone: "+971 50 123 4567", name: "أحمد", tags: ["موقع"] });
    expect(r.status).toBe(201);
    const made = (await r.json()).data;
    expect(made).toMatchObject({ created: true, contact: { phone: "971501234567", name: "أحمد" } });
    r = await call(contactsPost, "POST", token, "/contacts", { phone: "971501234567", email: "a@b.test" });
    expect((await r.json()).data).toMatchObject({ created: false, contact: { email: "a@b.test", name: "أحمد" } });
    expect((await q(`SELECT count(*)::int n FROM automation_job WHERE company_id=$1 AND event='contact.created'`, [CO]))[0].n).toBe(1);
    r = await call(contactsGet, "GET", token, "/contacts?phone=971501234567");
    expect((await r.json()).data.items).toHaveLength(1);
    // missing scope, then another company's data is invisible
    r = await call(msgPost, "POST", token, "/messages", { phone: "971501234567", text: "hi" });
    expect(r.status).toBe(403);
    const other = await createApiKey(adminOf(OTHER_CO, "x"), { name: "o", scopes: ["contacts:read"] }).catch(() => null);
    if (other) expect((await (await call(contactsGet, "GET", other, "/contacts?phone=971501234567")).json()).data.items).toHaveLength(0);
    const [k] = await q(`SELECT id FROM api_key WHERE company_id=$1`, [CO]);
    await revokeApiKey(adminOf(CO, A), k.id);
    expect((await call(contactsGet, "GET", token, "/contacts")).status).toBe(401);
  });

  it("cards and messages through the API follow the app's rules", async () => {
    const token = await createApiKey(adminOf(CO, A), { name: "CRM", scopes: ["cards:write", "contacts:write", "messages:send"] });
    await q(`INSERT INTO work_item_type (company_id, key, name_ar, name_en, stages, fields, rules) VALUES ($1, 'sales', 'مبيعات', 'Sales', '[{"key":"new","nameAr":"جديد","nameEn":"New"},{"key":"quote","nameAr":"عرض","nameEn":"Quote"}]', '[]', '{"statuses":["open","won","lost"],"lostNeedsReason":true}') ON CONFLICT DO NOTHING`, [CO]);
    const [type] = await q(`SELECT key, stages, rules FROM work_item_type WHERE company_id=$1 AND key='sales'`, [CO]);
    let r = await call(cardsPost, "POST", token, "/cards", { type: type.key, phone: "+971509990000", title: "From API" });
    expect(r.status).toBe(201);
    const card = (await r.json()).data;
    expect(card.stage).toBe(type.stages[0].key);
    r = await call(cardsPost, "POST", token, "/cards", { type: "nope", phone: "+971509990000" });
    expect(r.status).toBe(404);
    if (type.stages[1]) {
      r = await call(cardPatch, "PATCH", token, `/cards/${card.ref}`, { stage: type.stages[1].key }, { ref: String(card.ref) });
      expect((await r.json()).data.stage).toBe(type.stages[1].key);
    }
    if (type.rules.lostNeedsReason && type.rules.statuses.includes("lost")) {
      r = await call(cardPatch, "PATCH", token, `/cards/${card.ref}`, { status: "lost" }, { ref: String(card.ref) });
      expect(r.status).toBe(400);
    }
    await q(`UPDATE contact SET dnd = true WHERE company_id=$1 AND phone='971509990000'`, [CO]);
    r = await call(msgPost, "POST", token, "/messages", { phone: "971509990000", text: "hello" });
    expect(r.status).toBe(400);
    expect((await r.json()).error.message).toMatch(/not to be contacted/);
  });

  it("webhooks: public https only, signed, retried with backoff, logged", async () => {
    await expect(assertPublicUrl("http://example.com/x")).rejects.toThrow(/https/);
    await expect(assertPublicUrl("https://localhost/x")).rejects.toThrow(/public/);
    await expect(assertPublicUrl("https://127.0.0.1/x")).rejects.toThrow(/public/);
    await expect(assertPublicUrl("https://169.254.169.254/latest")).rejects.toThrow(/public/);
    await expect(assertPublicUrl("https://10.0.0.5/x")).rejects.toThrow(/public/);
    expect(await assertPublicUrl("https://93.184.216.34/hook")).toBe("https://93.184.216.34/hook");
    const { id, secret } = await createWebhook(adminOf(CO, A), { name: "n8n", url: "https://93.184.216.34/hook", events: ["contact.created", "bogus"] });
    const [ct] = await q(`INSERT INTO contact (company_id, phone, name) VALUES ($1,'971500000777','سارة') RETURNING id`, [CO]);
    await withSystem(CO, (tx) => queueWebhooks(tx, "contact.created", { contactId: ct.id }), app.db);
    await withSystem(CO, (tx) => queueWebhooks(tx, "item.created", { contactId: ct.id }), app.db); // not subscribed
    const seen: { url: string; headers: Record<string, string>; body: string }[] = [];
    let status = 500;
    setWebhookFetchForTests(async (url, init) => {
      seen.push({ url, headers: init.headers as Record<string, string>, body: init.body as string });
      return { status };
    });
    const now = new Date(Date.now() + 1000);
    expect(await deliverWebhooks(CO, app.db, now)).toBe(0);
    let [d] = await q(`SELECT status, attempts, next_at FROM webhook_delivery WHERE endpoint_id=$1`, [id]);
    expect(d).toMatchObject({ status: "pending", attempts: 1 });
    expect(new Date(d.next_at).getTime() - now.getTime()).toBe(60_000);
    status = 200;
    expect(await deliverWebhooks(CO, app.db, new Date(now.getTime() + 61_000))).toBe(1);
    [d] = await q(`SELECT status FROM webhook_delivery WHERE endpoint_id=$1`, [id]);
    expect(d.status).toBe("done");
    const last = seen[seen.length - 1];
    const body = JSON.parse(last.body);
    expect(body).toMatchObject({ event: "contact.created", data: { contact: { name: "سارة", phone: "971500000777" } } });
    const [, ts, v1] = /t=(\d+),v1=([0-9a-f]+)/.exec(last.headers["X-DTCRM-Signature"])!;
    expect(v1).toBe(signature(secret, Number(ts), last.body));
    const hooks = await listWebhooks(adminOf(CO, A));
    expect(hooks[0]).not.toHaveProperty("secretSealed");
    expect(hooks[0].events).toEqual(["contact.created"]);
  });

  it("requests for coming integrations are counted for the platform", async () => {
    await requestIntegration(agentOf(CO, "ag1"), "whatsapp_cloud", "نحتاج القوالب الرسمية");
    await requestIntegration(agentOf(CO, "ag1"), "whatsapp_cloud");
    await expect(requestIntegration(agentOf(CO, "ag1"), "webhooks")).rejects.toThrow(/unknown/);
    const d = await integrationDemand(app.db);
    expect(d.find((x) => x.key === "whatsapp_cloud")?.companies).toBe(1);
  });
});
