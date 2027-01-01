import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { appDb, ownerDb, resetData, CO, OTHER_CO } from "./helpers";
import { createApiKey } from "../src/lib/integrations/service";
import { API_SCOPES } from "../src/lib/integrations/reference";
import { processFlows } from "../src/lib/flows/run";

const app = appDb();
const owner = ownerDb();
const q = async (sql: string, p: unknown[] = []) => (await owner.pool.query(sql, p)).rows;
type H = (r: Request, c: { params: Promise<Record<string, string>> }) => Promise<Response>;
const routes = (import.meta as unknown as { glob: (p: string) => Record<string, () => Promise<unknown>> }).glob("../src/app/api/v1/**/route.ts");
/** Calls the route file behind a path like /automations/{id}/run. */
async function call(token: string, method: "GET" | "POST" | "PATCH", route: string, id = "", body?: unknown, headers: Record<string, string> = {}) {
  const [path, query = ""] = route.split("?");
  const mod = (await routes[`../src/app/api/v1${path.replace("{id}", "[id]")}/route.ts`]()) as Record<string, H>;
  const r = await mod[method](new Request(`https://x.test/api/v1${path.replace("{id}", id)}?${query}`, { method, headers: { authorization: `Bearer ${token}`, ...headers }, body: body ? JSON.stringify(body) : undefined }), { params: Promise.resolve({ id }) });
  return { status: r.status, ...((await r.json()) as { data?: any; error?: { code: string; message: string } }) }; // eslint-disable-line @typescript-eslint/no-explicit-any
}
const key = (scopes: readonly string[], companyId = CO) => createApiKey({ kind: "user", userId: companyId === CO ? "adm1" : "adm2", role: "admin", companyId }, { name: "k", scopes: [...scopes] });
let full: string;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  process.env.BETTER_AUTH_SECRET ??= "test-secret-for-api-only";
  await resetData(owner.pool);
  await owner.pool.query(`INSERT INTO setting (company_id, key, value) VALUES ($1,'settings.company','{"legalNameAr":"شركة الاختبار"}'), ($1,'settings.finance','{"vatStatus":"not_registered"}') ON CONFLICT DO NOTHING`, [CO]);
  await q(`INSERT INTO platform_setting (key, value) VALUES ('config', '{"rollout":{"flows":"plans"}}') ON CONFLICT (key) DO UPDATE SET value=excluded.value`);
  await q(`INSERT INTO "user" (id, name, email, role, company_id, email_verified) VALUES ('adm1','Admin','adm@co.test','admin',$1,true), ('adm2','A2','adm2@co.test','admin',$2,true)`, [CO, OTHER_CO]);
  await q(`INSERT INTO contact (company_id, phone, name) VALUES ($1,'971501112233','Ahmed')`, [CO]);
  await q(`INSERT INTO whatsapp_number (company_id, label, phone, status, type) VALUES ($1,'n','971500000099','connected','customer_service')`, [CO]);
  full = await key(API_SCOPES);
});
afterAll(async () => {
  await q(`DELETE FROM platform_setting WHERE key='config'`);
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

const definition = { trigger: { kind: "manual" }, steps: [{ id: "t", type: "add_tag", with: { tag: "api" } }] };

describe("API: automations", () => {
  it("draft → check → publish → run once per key → read the run", async () => {
    const made = await call(full, "POST", "/automations", "", { name: "From API", definition: { ...definition, steps: [] } });
    const id = made.data.id;
    expect(made.data.issues[0]).toMatchObject({ code: "no_steps" });
    expect(await call(full, "POST", "/automations/{id}/publish", id)).toMatchObject({ status: 422, error: { code: "invalid" } });
    expect((await call(full, "POST", "/automations/{id}/validate", id, { definition })).data).toEqual({ valid: true, issues: [] });
    expect((await call(full, "PATCH", "/automations/{id}", id, { definition })).data.issues).toEqual([]);
    expect((await call(full, "POST", "/automations/{id}/publish", id)).data).toMatchObject({ version: 1, active: true });
    const h = { "idempotency-key": "order-7" };
    const a = await call(full, "POST", "/automations/{id}/run", id, { phone: "+971501112233" }, h);
    const b = await call(full, "POST", "/automations/{id}/run", id, { phone: "+971501112233" }, h);
    expect(a.data.started).toBe(true);
    expect(b.data).toEqual({ run_id: a.data.run_id, started: false });
    await processFlows(CO, app.db, { now: () => new Date(Date.now() + 1000) });
    expect((await call(full, "GET", "/automation-runs/{id}", a.data.run_id)).data).toMatchObject({ status: "done", steps: [{ step_id: "t", status: "done" }] });
    expect((await call(full, "GET", "/automation-runs?status=done")).data.items).toHaveLength(1);
    expect((await call(full, "POST", "/automations/{id}/disable", id)).data.active).toBe(false);
    expect((await call(full, "GET", "/automations")).data.items[0]).toMatchObject({ id, active: false, runs: 1 });
    expect((await call(full, "GET", "/automations/{id}/versions", id)).data.items).toHaveLength(1);
  });
  it("writing never means publishing; another company's key finds nothing; a package without it is refused", async () => {
    const writer = await key(["automations:read", "automations:write"]);
    const { data } = await call(writer, "POST", "/automations", "", { name: "x", definition });
    expect((await call(writer, "POST", "/automations/{id}/publish", data.id)).status).toBe(403);
    const other = await key(API_SCOPES, OTHER_CO);
    expect((await call(other, "GET", "/automations/{id}", data.id)).status).toBe(404);
    expect((await call(other, "POST", "/automations/{id}/publish", data.id)).status).toBe(404);
    await q(`UPDATE company SET features='{"flows":false}' WHERE id=$1`, [CO]);
    expect(await call(full, "GET", "/automations")).toMatchObject({ status: 403, error: { code: "not_in_plan" } });
    await q(`UPDATE company SET features='{}' WHERE id=$1`, [CO]);
  });
  it("the registry and the new finance steps answer", async () => {
    const reg = (await call(full, "GET", "/automation-registry")).data;
    expect(reg.actions.find((x: { key: string }) => x.key === "issue_doc")).toMatchObject({ posts_to_books: true, needs: "doc" });
    const quote = (await call(full, "POST", "/finance/documents", "", { kind: "quote", phone: "+971501112233", issue: true, lines: [{ description: "A", qty: 2, unit_price: "50" }] })).data;
    const inv = (await call(full, "POST", "/finance/documents/{id}/invoice", quote.id)).data;
    expect(inv).toMatchObject({ kind: "invoice", status: "draft", total: "100.000" });
    expect((await call(full, "POST", "/finance/documents/{id}/send", inv.id)).status).toBe(422);
    await call(full, "POST", "/finance/documents/{id}/issue", inv.id);
    expect((await call(full, "POST", "/finance/documents/{id}/send", inv.id)).data.message_id).toBeTruthy();
    expect((await call(full, "POST", "/finance/documents/{id}/delivery", inv.id)).data).toMatchObject({ kind: "delivery" });
    const paid = (await call(full, "POST", "/finance/documents/{id}/payments", inv.id, { amount: "100", method: "cash" })).data;
    expect((await call(full, "POST", "/finance/payments/{id}/send", paid.payments[0].id)).data.message_id).toBeTruthy();
  });
});
