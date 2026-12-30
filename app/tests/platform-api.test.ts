import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import * as s from "@/db/schema";
import { API_SCOPES } from "@/lib/integrations/catalog";
import { authenticateApiKey, setWebhookFetchForTests, signature } from "@/lib/integrations/service";
import { collectPlatformEvents, companyEvent, deliverPlatformWebhooks, prunePlatformApi } from "@/lib/platform-api/events";
import { HANDLERS } from "@/lib/platform-api/handlers";
import { PLATFORM_ENDPOINTS, PLATFORM_EVENTS, PLATFORM_SCOPES } from "@/lib/platform-api/reference";
import { matchEndpoint, platformApi, toApiError } from "@/lib/platform-api/router";
import { cleanIps, createPlatformKey, createPlatformWebhook, ipAllowed, listPlatformKeys, revokePlatformKey } from "@/lib/platform-api/service";
import * as people from "@/lib/platform/people";
import { appDb, CO, OTHER_CO, ownerDb, resetData } from "./helpers";
import { appUrl } from "./urls";

process.env.DATABASE_URL = appUrl;
process.env.BETTER_AUTH_SECRET ??= "test-secret-test-secret-test";
process.env.BETTER_AUTH_URL = "https://crm.test";
const app = appDb();
const own = ownerDb();
const boss = { id: "boss", platformRole: "admin" as const, platformPermissions: {} };
let key = "";

async function call(method: string, path: string, body?: unknown, opts: { key?: string; ip?: string } = {}) {
  const [p] = path.split("?");
  const req = new Request(`https://crm.test/api/platform/v1${path}`, { method, headers: { authorization: `Bearer ${opts.key ?? key}`, "x-forwarded-for": opts.ip ?? "203.0.113.7" }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const res = await platformApi(req, p.slice(1).split("/"));
  return { status: res.status, ...((await res.json()) as { data?: any; error?: { code: string; message: string } }) }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

beforeEach(async () => {
  await resetData(own.pool);
  await own.pool.query(`DELETE FROM platform_api_log; DELETE FROM platform_api_key; DELETE FROM platform_webhook; DELETE FROM platform_setting WHERE key IN ('plans', 'config'); DELETE FROM password_token;
    INSERT INTO platform_setting (key, value) VALUES ('platform_events', '{"after":0}') ON CONFLICT (key) DO UPDATE SET value = '{"after":0}'`);
  await own.db.insert(s.user).values([
    { id: "boss", name: "Boss", email: "boss@x.test", role: "admin", companyId: null, platformRole: "admin" },
    { id: "helper", name: "Helper", email: "helper@x.test", role: "admin", companyId: null, platformRole: "staff" },
    { id: "adminA", name: "Admin A", email: "a@x.test", role: "admin", companyId: CO },
    { id: "agentA", name: "Agent A", email: "g@x.test", role: "agent", companyId: CO },
  ]);
  key = await createPlatformKey(boss, { name: "Test", scopes: [...PLATFORM_SCOPES] });
});
afterAll(async () => { setWebhookFetchForTests(null); await app.pool.end(); await own.pool.end(); });

describe("the reference and the server are the same list", () => {
  it("every endpoint has a handler and the other way round", () => {
    expect(Object.keys(HANDLERS).sort()).toEqual(PLATFORM_ENDPOINTS.flatMap((g) => g.endpoints).map((e) => `${e.method} ${e.path}`).sort());
  });
  it("every permission is used, and examples are real JSON", () => {
    const used = new Set(PLATFORM_ENDPOINTS.flatMap((g) => g.endpoints).map((e) => e.scope));
    expect(PLATFORM_SCOPES.filter((x) => !used.has(x))).toEqual([]);
    for (const e of PLATFORM_ENDPOINTS.flatMap((g) => g.endpoints)) {
      if (e.example) expect(() => JSON.parse(e.example!), e.path).not.toThrow();
      expect(e.en, e.path).not.toMatch(/[\u0600-\u06FF]/);
    }
  });
  it("fixed words win over parameters", () => {
    expect(matchEndpoint("GET", ["companies", "x", "numbers"])?.e.path).toBe("/companies/{id}/numbers");
    expect(matchEndpoint("POST", ["companies", "x", "nothing"])).toBeNull();
  });
  it("OpenAPI covers every endpoint with unique names", async () => {
    const res = await platformApi(new Request("https://crm.test/api/platform/v1/openapi.json", { headers: { authorization: `Bearer ${key}` } }), ["openapi.json"]);
    const doc = await res.json();
    expect(doc.servers[0].url).toBe("https://crm.test/api/platform/v1");
    const ops = Object.values(doc.paths).flatMap((p) => Object.values(p as object)) as { operationId: string }[];
    expect(ops.length).toBe(Object.keys(HANDLERS).length);
    expect(new Set(ops.map((o) => o.operationId)).size).toBe(ops.length);
  });
});

describe("keys", () => {
  it("stores a hash only, and only a platform admin makes them", async () => {
    const [row] = await own.db.select().from(s.platformApiKey);
    expect(JSON.stringify(row)).not.toContain(key);
    await expect(createPlatformKey({ id: "helper", platformRole: "staff", platformPermissions: {} }, { name: "x", scopes: ["companies:read"] })).rejects.toThrow("forbidden");
    await expect(createPlatformKey(boss, { name: "x", scopes: ["nonsense"] })).rejects.toThrow("permission");
  });
  it("refuses missing, wrong, revoked and expired keys, and keys whose maker lost the role", async () => {
    expect((await call("GET", "/me", undefined, { key: "" })).status).toBe(401);
    expect((await call("GET", "/me", undefined, { key: "dtp_" + "a".repeat(43) })).status).toBe(401);
    expect((await call("GET", "/me")).data.name).toBe("Test");
    await own.pool.query(`UPDATE platform_api_key SET expires_at = now() - interval '1 minute'`);
    expect((await call("GET", "/me")).status).toBe(401);
    await own.pool.query(`UPDATE platform_api_key SET expires_at = NULL`);
    await own.pool.query(`UPDATE "user" SET platform_role = 'staff' WHERE id = 'boss'`);
    expect((await call("GET", "/me")).status).toBe(401);
    await own.pool.query(`UPDATE "user" SET platform_role = 'admin' WHERE id = 'boss'`);
    const [k] = await listPlatformKeys(boss);
    await revokePlatformKey(boss, k.id);
    expect((await call("GET", "/me")).status).toBe(401);
  });
  it("needs the endpoint's permission", async () => {
    const small = await createPlatformKey(boss, { name: "Small", scopes: ["companies:read"] });
    expect((await call("GET", "/companies", undefined, { key: small })).status).toBe(200);
    for (const e of PLATFORM_ENDPOINTS.flatMap((g) => g.endpoints).filter((x) => x.scope && x.scope !== "companies:read"))
      expect((await call(e.method, e.path.replace(/\{\w+\}/g, CO), e.method === "GET" ? undefined : {}, { key: small })).error?.code, e.path).toBe("missing_scope");
  });
  it("can be tied to addresses", async () => {
    expect(ipAllowed(["203.0.113.0/24"], "203.0.113.9")).toBe(true);
    expect(ipAllowed(["203.0.113.0/24"], "::ffff:203.0.113.9")).toBe(true);
    expect(ipAllowed(["203.0.113.0/24"], "198.51.100.1")).toBe(false);
    expect(ipAllowed(["2001:db8::/32"], "2001:db8::5")).toBe(true);
    expect(ipAllowed(["203.0.113.1"], null)).toBe(false);
    expect(() => cleanIps(["example.com"])).toThrow();
    expect(() => cleanIps(["1.2.3.4/99"])).toThrow();
    const tied = await createPlatformKey(boss, { name: "Tied", scopes: ["companies:read"], allowedIps: ["198.51.100.1"] });
    expect((await call("GET", "/companies", undefined, { key: tied })).error?.code).toBe("ip_not_allowed");
    // An address the caller writes in front of the real one proves nothing.
    expect((await call("GET", "/companies", undefined, { key: tied, ip: "198.51.100.1, 203.0.113.7" })).status).toBe(403);
    expect((await call("GET", "/companies", undefined, { key: tied, ip: "198.51.100.1" })).status).toBe(200);
  });
  it("logs changes and refusals without their content, and stops at 120 a minute", async () => {
    await call("GET", "/me");
    await call("POST", "/users/agentA/password", { password: "very-secret-pass" });
    const log = await own.db.select().from(s.platformApiLog);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ method: "POST", path: "/users/agentA/password", status: 200, ip: "203.0.113.7" });
    expect(JSON.stringify(log)).not.toContain("very-secret");
    let last = 200;
    for (let i = 0; i < 125 && last === 200; i++) last = (await call("GET", "/me")).status;
    expect(last).toBe(429);
  });
  it("keys, logs and event addresses cannot be read from inside a company", async () => {
    const c = await app.pool.connect();
    try {
      await c.query(`BEGIN; SELECT set_config('app.role','admin',true), set_config('app.company_id','${CO}',true), set_config('app.user_id','adminA',true)`);
      for (const t of ["platform_api_key", "platform_api_log", "platform_webhook", "platform_webhook_delivery"]) expect((await c.query(`SELECT * FROM ${t}`)).rowCount, t).toBe(0);
    } finally { await c.query("ROLLBACK"); c.release(); }
  });
});

describe("companies", () => {
  it("creates one with owner, package and trial, then renews it", async () => {
    const r = await call("POST", "/companies", { name: "Noor", slug: "noor", owner: { name: "Ali", email: "ali@noor.test", password: "a-long-password" }, plan: "pro", trial_days: 14 });
    expect(r.status).toBe(201);
    expect(r.data).toMatchObject({ name: "Noor", slug: "noor", status: "trial", plan: "pro" });
    const id = r.data.id;
    const p = await call("PATCH", `/companies/${id}`, { status: "active", subscription_ends_on: "2027-12-31" });
    expect(p.data.status).toBe("active");
    expect(new Date(p.data.subscription_ends_at).toISOString()).toBe("2027-12-31T19:59:59.000Z");
    expect((await call("GET", "/companies?ends_before=2028-01-05")).data.items.map((x: { id: string }) => x.id)).toEqual([id]);
    expect((await call("POST", "/companies", { name: "Noor 2", slug: "noor", owner: { name: "B", email: "b@noor.test", password: "a-long-password" } })).status).toBe(409);
  });
  it("checks its input", async () => {
    expect((await call("GET", "/companies/not-an-id")).status).toBe(404);
    expect((await call("GET", "/companies/00000000-0000-4000-8000-0000000000ff")).status).toBe(404);
    expect((await call("PATCH", `/companies/${CO}`, {})).status).toBe(422);
    expect((await call("PATCH", `/companies/${CO}`, { subscription_ends_on: "2027-02-31" })).status).toBe(422);
    expect((await call("POST", `/companies/${CO}/plan`, { plan: "gold" })).status).toBe(422);
    expect((await call("PATCH", `/companies/${CO}/features`, { features: { nope: true } })).status).toBe(422);
    expect((await call("GET", "/nothing")).error?.code).toBe("unknown_endpoint");
  });
  it("package, features and extras; what is not sent stays", async () => {
    expect((await call("POST", `/companies/${CO}/plan`, { plan: "full" })).data.plan).toBe("full");
    const f = (await call("PATCH", `/companies/${CO}/features`, { features: { campaigns: false } })).data.features;
    expect(f).toMatchObject({ campaigns: false, inbox: true });
    await call("PATCH", `/companies/${CO}/extras`, { extra_numbers: 2 });
    expect((await call("PATCH", `/companies/${CO}/extras`, { extra_users: 3 })).data.limits).toMatchObject({ extra_numbers: 2, extra_users: 3 });
  });
  it("pause, resume, stop, reactivate, delete and restore", async () => {
    expect((await call("POST", `/companies/${CO}/pause`, { resume_on: "2099-01-01" })).data.status).toBe("paused");
    expect((await call("POST", `/companies/${CO}/resume`)).data.status).toBe("active");
    expect((await call("POST", `/companies/${CO}/stop`)).data.status).toBe("cancelled");
    expect((await call("POST", `/companies/${CO}/reactivate`)).data.status).toBe("active");
    expect((await call("DELETE", `/companies/${CO}`)).error?.code).toBe("confirm_required");
    expect((await call("DELETE", `/companies/${CO}`, { confirm: "delete" })).data.status).toBe("archived");
    expect((await call("GET", "/companies")).data.items.map((x: { id: string }) => x.id)).not.toContain(CO);
    expect((await call("GET", "/companies?status=archived")).data.total).toBe(1);
    expect((await call("POST", `/companies/${CO}/restore`)).data.status).not.toBe("archived");
  });
  it("the demo account and the platform's own company are out of reach", async () => {
    await own.pool.query(`UPDATE company SET is_demo = true WHERE id = $1`, [CO]);
    await own.pool.query(`UPDATE company SET is_operator = true WHERE id = $1`, [OTHER_CO]);
    try {
      expect((await call("POST", `/companies/${CO}/stop`)).status).toBe(404);
      expect((await call("DELETE", `/companies/${OTHER_CO}`, { confirm: "delete" })).status).toBe(404);
      expect((await call("GET", `/companies/${OTHER_CO}/api-keys`)).status).toBe(200);
    } finally { await own.pool.query(`UPDATE company SET is_demo = false, is_operator = false`); }
  });
  it("settings: only what is sent changes, unknown fields are refused, no mail", async () => {
    const before = (await call("GET", `/companies/${CO}/settings`)).data;
    const r = await call("PATCH", `/companies/${CO}/settings/region`, { currency: "OMR" });
    expect(r.status).toBe(200);
    expect(r.data).toEqual({ ...before.region, currency: "OMR" });
    expect((await call("PATCH", `/companies/${CO}/settings/region`, { curency: "OMR" })).status).toBe(422);
    expect((await call("PATCH", `/companies/${CO}/settings/mail`, { user: "x" })).status).toBe(422);
    expect(JSON.stringify(before.mail)).not.toMatch(/"password":"[^"]/);
    expect((await call("GET", `/companies/${OTHER_CO}/settings`)).data.region.currency).toBe(before.region.currency);
  });
  it("makes a company key that works there only, visible to its admin and logged", async () => {
    const r = await call("POST", `/companies/${CO}/api-keys`, { name: "Site", scopes: ["contacts:read"] });
    expect(r.status).toBe(201);
    expect(r.data.base_url).toBe("https://crm.test/api/v1");
    expect(await authenticateApiKey(r.data.key)).toMatchObject({ companyId: CO });
    const keys = (await call("GET", `/companies/${CO}/api-keys`)).data;
    expect(keys.items[0]).toMatchObject({ name: "Site", scopes: ["contacts:read"] });
    expect(keys.scopes).toEqual(API_SCOPES);
    expect((await call("DELETE", `/companies/${OTHER_CO}/api-keys/${keys.items[0].id}`)).status).toBe(404);
    expect((await call("DELETE", `/companies/${CO}/api-keys/${keys.items[0].id}`)).status).toBe(200);
    expect(await authenticateApiKey(r.data.key)).toBeNull();
    expect((await call("GET", "/audit")).data.items[0].action).toBe("company_key");
    expect((await call("POST", `/companies/${CO}/api-keys`, { name: "x", scopes: ["everything"] })).status).toBe(422);
  });
});

describe("users", () => {
  it("adds someone to two companies, changes them, hands over and removes", async () => {
    const r = await call("POST", "/users", { name: "Mona", email: "mona@x.test", password: "password-one", companies: [{ company_id: CO, role: "admin" }, { company_id: OTHER_CO, preset: "sales" }] });
    expect(r.status).toBe(201);
    expect(r.data.companies).toHaveLength(2);
    const id = r.data.id;
    expect((await call("GET", "/users?type=multi")).data.items.map((u: { id: string }) => u.id)).toEqual([id]);
    expect((await call("PATCH", `/users/${id}`, { phone: "+971500000123" })).data).toMatchObject({ name: "Mona", email: "mona@x.test" });
    const seat = (await call("PATCH", `/users/${id}/companies/${OTHER_CO}`, { role: "agent", permissions: { inbox: { level: "read" } } })).data.companies.find((c: { company_id: string }) => c.company_id === OTHER_CO);
    expect(seat.permissions).toMatchObject({ inbox: { level: "read" } });
    expect((await call("PATCH", `/users/${id}/companies/${OTHER_CO}`, { permissions: { inbox: "write" } })).status).toBe(422);
    expect((await call("POST", `/users/${id}/companies/${CO}/handover`, { to_user_id: "agentA" })).status).toBe(200);
    expect((await call("DELETE", `/users/${id}/companies/${OTHER_CO}`, { confirm: "delete" })).data).toEqual({ removed: true, account_deleted: false });
    expect((await call("GET", `/users/${r.data.companies[0].user_id_in_company}`)).data.companies).toHaveLength(1);
  });
  it("changing one thing leaves the rest of the account as it was", async () => {
    const before = (await call("GET", "/users/agentA")).data;
    const after = (await call("PATCH", "/users/agentA", { name: "Agent Z" })).data;
    expect(after).toEqual({ ...before, name: "Agent Z" });
  });
  it("changing an email needs the same permission as setting a password", async () => {
    const k = await createPlatformKey(boss, { name: "W", scopes: ["users:write"] });
    expect((await call("PATCH", "/users/agentA", { email: "new@x.test" }, { key: k })).error?.code).toBe("missing_scope");
    expect((await call("PATCH", "/users/agentA", { name: "Ok" }, { key: k })).status).toBe(200);
  });
  it("never touches the platform team, even through a company seat", async () => {
    const seat = await people.assignCompany(boss, "helper", { companyId: CO, role: "agent" });
    for (const id of ["boss", "helper", seat]) {
      expect((await call("GET", `/users/${id}`)).status, id).toBe(200);
      for (const [m, p, b] of [["PATCH", "", { email: "evil@x.test" }], ["POST", "/password", { password: "evil-password" }], ["POST", "/send-link", {}], ["POST", "/sign-out", {}], ["POST", "/companies", { company_id: OTHER_CO }], ["PATCH", `/companies/${CO}`, { role: "admin" }], ["DELETE", `/companies/${CO}`, { confirm: "delete" }], ["POST", `/companies/${CO}/handover`, {}]] as const)
        expect((await call(m, `/users/${id}${p}`, b)).error?.code, `${id} ${m} ${p}`).toBe("platform_account");
    }
    expect((await own.db.select().from(s.user).where(eq(s.user.email, "evil@x.test"))).length).toBe(0);
  });
  it("cannot give platform access: such fields do nothing", async () => {
    const r = await call("POST", "/users", { name: "Eve", email: "eve@x.test", password: "password-one", platform_role: "admin", platformRole: "admin", companies: [{ company_id: CO }] });
    expect(r.data.platform_role).toBeNull();
    // An address already on the platform team is refused, not joined.
    expect((await call("POST", "/users", { name: "X", email: "helper@x.test", companies: [{ company_id: CO }] })).status).toBe(409);
  });
});

describe("packages, settings, reports and system", () => {
  it("changes one package and leaves the others, and null means no limit", async () => {
    const before = (await call("GET", "/plans")).data.items;
    const r = await call("PATCH", "/plans/pro", { pricing: { monthly: 299 }, limits: { users: null } });
    expect(r.data.pricing).toEqual({ ...before[1].pricing, monthly: 299 });
    expect(r.data.limits).toEqual({ ...before[1].limits, users: null });
    const after = (await call("GET", "/plans")).data.items;
    expect([after[0], after[2], after[3]]).toEqual([before[0], before[2], before[3]]);
    expect((await call("PATCH", "/plans/pro", { features: ["nope"] })).status).toBe(422);
    expect((await call("PATCH", "/plans/pro", { limits: { users: "many" } })).status).toBe(422);
  });
  it("changes a settings section by field; protected ones are not offered", async () => {
    const all = (await call("GET", "/settings")).data;
    expect(Object.keys(all)).not.toContain("retention");
    const r = await call("PATCH", "/settings/general", { name: "DT Test" });
    expect(r.data).toEqual({ ...all.general, name: "DT Test" });
    expect((await call("PATCH", "/settings/retention", { companyPurgeHours: 1 })).status).toBe(422);
    expect((await call("PATCH", "/settings/brand", { logo: "x" })).status).toBe(422);
    expect((await call("PATCH", "/settings/general", { nme: "x" })).status).toBe(422);
  });
  it("reports, audit and system answer", async () => {
    const o = (await call("GET", "/reports/overview")).data;
    expect(o).toMatchObject({ companies: 2, by_status: { active: 2 } });
    expect((await call("GET", "/reports/companies")).data.items).toHaveLength(2);
    await call("POST", `/companies/${CO}/plan`, { plan: "basic" });
    expect((await call("GET", "/audit")).data.items[0]).toMatchObject({ action: "plan", company_id: CO, actor_user_id: "boss" });
    expect((await call("GET", "/audit")).data.items[0].at).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);
    expect((await call("GET", "/system")).data).toMatchObject({ database: true, numbers_disconnected: [] });
    expect((await call("GET", "/demo")).data.exists).toBe(false);
    expect((await call("POST", "/demo/reset")).status).toBe(404);
  });
  it("database details never reach the caller", () => {
    expect(toApiError(new Error("Failed query: select secret")).message).not.toContain("secret");
    expect(toApiError(Object.assign(new Error("Failed query: x"), { cause: { code: "23505" } })).status).toBe(409);
  });
});

describe("outgoing events", () => {
  const age = () => own.pool.query(`UPDATE audit_log SET at = now() - interval '1 minute'`);
  it("whatever is logged is sent once, signed, without secrets; the demo stays silent", async () => {
    const { secret } = await createPlatformWebhook(boss, { url: "https://93.184.216.34/h", events: ["company.plan_changed", "company.stopped", "user.created", "number.disconnected"] });
    await call("POST", `/companies/${CO}/plan`, { plan: "full" });
    await call("POST", "/users", { name: "New", email: "new@x.test", password: "password-one", companies: [{ company_id: CO }] });
    await call("POST", `/companies/${CO}/api-keys`, { name: "k", scopes: ["contacts:read"] });
    expect(await collectPlatformEvents()).toBe(0); // too fresh: another change may still be saving
    await age();
    expect(await collectPlatformEvents()).toBe(2);
    expect(await collectPlatformEvents()).toBe(0);
    expect(await companyEvent("number.disconnected", CO, { number: { id: "n" } })).toBe(1);
    const got: { event: string; body: string; sig: string }[] = [];
    setWebhookFetchForTests((async (_u: string, i: RequestInit) => { const h = i.headers as Record<string, string>; got.push({ event: h["X-DTCRM-Event"], body: String(i.body), sig: h["X-DTCRM-Signature"] }); return new Response("ok"); }) as unknown as typeof fetch);
    expect(await deliverPlatformWebhooks(undefined, new Date(Date.now() + 5))).toBe(3); // the database clock is finer than ours
    expect(got.map((g) => g.event).sort()).toEqual(["company.plan_changed", "number.disconnected", "user.created"]);
    const plan = got.find((g) => g.event === "company.plan_changed")!;
    expect(JSON.parse(plan.body).data.company).toMatchObject({ id: CO, plan: "full" });
    const [ts, v1] = plan.sig.split(",").map((x) => x.split("=")[1]);
    expect(v1).toBe(signature(secret, Number(ts), plan.body));
    expect(JSON.stringify(got)).not.toContain("password-one");
    await own.pool.query(`UPDATE company SET is_demo = true WHERE id = $1`, [CO]);
    expect(await companyEvent("number.disconnected", CO, {})).toBe(0);
  });
  it("retries with gaps, then gives up, and switches off a dead address", async () => {
    const { id } = await createPlatformWebhook(boss, { url: "https://93.184.216.34/h", events: ["number.disconnected"] });
    await companyEvent("number.disconnected", CO, {});
    setWebhookFetchForTests((async () => new Response("no", { status: 500 })) as unknown as typeof fetch);
    let now = new Date(Date.now() + 1000);
    for (let i = 0; i < 6; i++) { await deliverPlatformWebhooks(undefined, now); now = new Date(now.getTime() + 24 * 3600e3); }
    const [d] = await own.db.select().from(s.platformWebhookDelivery);
    expect(d).toMatchObject({ status: "failed", attempts: 6, responseCode: 500 });
    await own.db.update(s.platformWebhook).set({ failures: 49 }).where(eq(s.platformWebhook.id, id));
    await companyEvent("number.disconnected", CO, {});
    await deliverPlatformWebhooks(undefined, now);
    expect((await own.db.select().from(s.platformWebhook))[0].active).toBe(false);
    await prunePlatformApi(undefined, new Date(Date.now() + 40 * 86_400_000));
    expect((await own.db.select({ n: sql<number>`count(*)::int` }).from(s.platformWebhookDelivery))[0].n).toBe(0);
  });
  it("is managed through the API too; private addresses are refused", async () => {
    expect((await call("POST", "/webhooks", { url: "https://127.0.0.1/x", events: ["company.created"] })).status).toBe(422);
    const r = await call("POST", "/webhooks", { url: "https://93.184.216.34/x", events: ["company.created"] });
    expect(r.data.secret).toMatch(/^whsec_/);
    expect((await call("PATCH", `/webhooks/${r.data.id}`, { active: false })).status).toBe(200);
    expect((await call("GET", "/webhooks")).data).toMatchObject({ items: [{ active: false }], events: PLATFORM_EVENTS.map((e) => e.key) });
    expect((await call("DELETE", `/webhooks/${r.data.id}`)).status).toBe(200);
    expect((await call("POST", `/webhooks/${r.data.id}/test`)).status).toBe(404);
  });
});
