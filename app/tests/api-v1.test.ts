import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { createApiKey } from "../src/lib/integrations/service";
import { API_SCOPES } from "../src/lib/integrations/reference";
import * as contacts from "../src/app/api/v1/contacts/route";
import * as contactOne from "../src/app/api/v1/contacts/[id]/route";
import * as contactTags from "../src/app/api/v1/contacts/[id]/tags/route";
import * as cards from "../src/app/api/v1/cards/route";
import * as cardOne from "../src/app/api/v1/cards/[ref]/route";
import * as notes from "../src/app/api/v1/cards/[ref]/notes/route";
import * as tasks from "../src/app/api/v1/tasks/route";
import * as taskOne from "../src/app/api/v1/tasks/[id]/route";
import * as workflows from "../src/app/api/v1/workflows/route";
import * as users from "../src/app/api/v1/users/route";
import * as docs from "../src/app/api/v1/finance/documents/route";
import * as pay from "../src/app/api/v1/finance/documents/[id]/payments/route";

const app = appDb();
const owner = ownerDb();
const q = async (sql: string, p: unknown[] = []) => (await owner.pool.query(sql, p)).rows;
type H = (r: Request, c: { params: Promise<Record<string, string>> }) => Promise<Response>;
const call = async (h: H, method: string, token: string, path: string, body?: unknown, params: Record<string, string> = {}) => {
  const r = await h(new Request(`https://x.test/api/v1${path}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), { params: Promise.resolve(params) });
  return { status: r.status, json: await r.json() };
};
let full: string;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  process.env.BETTER_AUTH_SECRET ??= "test-secret-for-api-only";
  await resetData(owner.pool);
  await owner.pool.query(`INSERT INTO setting (company_id, key, value) VALUES ($1,'settings.company','{"legalNameAr":"شركة الاختبار"}'), ($1,'settings.finance','{"vatStatus":"not_registered"}') ON CONFLICT DO NOTHING`, [CO]);
  await q(`INSERT INTO "user" (id, name, email, role, company_id, email_verified) VALUES ('adm1','Admin','adm@co.test','admin',$1,true), ('ag1','Agent','ag@co.test','agent',$1,true), ('ag2','Agent2','ag2@co.test','agent',$1,true)`, [CO]);
  await q(`INSERT INTO work_item_type (company_id, key, name_ar, name_en, stages) VALUES ($1,'sales','مبيعات','Sales','[{"key":"new","nameAr":"جديد"},{"key":"won","nameAr":"تم"}]')`, [CO]);
  full = await createApiKey({ kind: "user", userId: "adm1", role: "admin", companyId: CO }, { name: "all", scopes: [...API_SCOPES] });
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("API v1, the whole surface", () => {
  it("customers: update, owner (cards follow), tags, delete; scopes enforced", async () => {
    const made = (await call(contacts.POST, "POST", full, "/contacts", { phone: "+971501112233", name: "Ahmed" })).json.data.contact;
    const card = (await call(cards.POST, "POST", full, "/cards", { type: "sales", contact_id: made.id })).json.data;
    let r = await call(contactOne.PATCH, "PATCH", full, `/contacts/${made.id}`, { owner_user_id: "ag1", do_not_disturb: true, custom: { city: "Muscat" } }, { id: made.id });
    expect(r.json.data).toMatchObject({ owner_user_id: "ag1", do_not_disturb: true, custom: { city: "Muscat" } });
    expect((await call(cardOne.GET, "GET", full, `/cards/${card.ref}`, undefined, { ref: String(card.ref) })).json.data.assignee_user_id).toBe("ag1");
    // assigning the card moves the customer to that employee
    await call(cardOne.PATCH, "PATCH", full, `/cards/${card.ref}`, { assignee_user_id: "ag2" }, { ref: String(card.ref) });
    expect((await call(contactOne.GET, "GET", full, `/contacts/${made.id}`, undefined, { id: made.id })).json.data.owner_user_id).toBe("ag2");
    r = await call(contactTags.POST, "POST", full, `/contacts/${made.id}/tags`, { tags: ["vip", "web"] }, { id: made.id });
    expect(r.json.data.tags.sort()).toEqual(["vip", "web"]);
    r = await call(contactTags.DELETE, "DELETE", full, `/contacts/${made.id}/tags`, { tags: ["web"] }, { id: made.id });
    expect(r.json.data.tags).toEqual(["vip"]);
    const readOnly = await createApiKey({ kind: "user", userId: "adm1", role: "admin", companyId: CO }, { name: "ro", scopes: ["contacts:read"] });
    expect((await call(contactOne.DELETE, "DELETE", readOnly, `/contacts/${made.id}`, undefined, { id: made.id })).status).toBe(403);
    expect((await call(contactOne.DELETE, "DELETE", full, `/contacts/${made.id}`, undefined, { id: made.id })).json.data).toEqual({ deleted: true, id: made.id });
    expect((await call(contactOne.GET, "GET", full, `/contacts/${made.id}`, undefined, { id: made.id })).status).toBe(404);
  });

  it("notes, tasks, workflows and employees", async () => {
    const made = (await call(contacts.POST, "POST", full, "/contacts", { phone: "+971501112244" })).json.data.contact;
    const card = (await call(cards.POST, "POST", full, "/cards", { type: "sales", contact_id: made.id })).json.data;
    await call(notes.POST, "POST", full, `/cards/${card.ref}/notes`, { body: "اتصل بعد الظهر" }, { ref: String(card.ref) });
    expect((await call(notes.GET, "GET", full, `/cards/${card.ref}/notes`, undefined, { ref: String(card.ref) })).json.data.items[0].body).toBe("اتصل بعد الظهر");
    const t = (await call(tasks.POST, "POST", full, "/tasks", { title: "متابعة", assignee_user_id: "ag1", card_ref: card.ref, due_at: "2027-01-05T09:00:00+04:00" })).json.data;
    expect(t).toMatchObject({ title: "متابعة", status: "open", contact_id: made.id });
    expect((await call(taskOne.PATCH, "PATCH", full, `/tasks/${t.id}`, { done: true }, { id: t.id })).json.data.status).toBe("done");
    expect((await call(tasks.GET, "GET", full, "/tasks?status=done")).json.data.items).toHaveLength(1);
    expect((await call(workflows.GET, "GET", full, "/workflows")).json.data.items[0].key).toBe("sales");
    expect((await call(users.GET, "GET", full, "/users")).json.data.items.map((u: { role: string }) => u.role).sort()).toEqual(["employee", "employee", "manager"]);
  });

  it("finance: an invoice issued and paid through the API; blocked when the plan lacks finance", async () => {
    const r = await call(docs.POST, "POST", full, "/finance/documents", { kind: "invoice", phone: "+971501112255", issue: true, lines: [{ description: "Service", qty: 1, unit_price: "100" }] });
    expect(r.status).toBe(404); // the customer must exist first
    await call(contacts.POST, "POST", full, "/contacts", { phone: "+971501112255" });
    const inv = (await call(docs.POST, "POST", full, "/finance/documents", { kind: "invoice", phone: "+971501112255", issue: true, lines: [{ description: "Service", qty: 1, unit_price: "100" }] })).json.data;
    expect(inv.number).toMatch(/^INV-/);
    const paid = (await call(pay.POST, "POST", full, `/finance/documents/${inv.id}/payments`, { amount: inv.total, method: "cash" }, { id: inv.id })).json.data;
    expect(paid.status).toBe("paid");
    await q(`UPDATE company SET features = '{"finance": false}' WHERE id = $1`, [CO]);
    const blocked = await call(docs.GET, "GET", full, "/finance/documents?kind=invoice");
    expect(blocked).toMatchObject({ status: 403, json: { error: { code: "not_in_plan" } } });
  });
});
