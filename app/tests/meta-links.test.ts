import { createHmac } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appDb, CO, OTHER_CO, ownerDb, resetData } from "./helpers";
import { getPool, type Actor } from "../src/db/client";
import { saveMetaApp } from "../src/lib/meta/app";
import { MetaError, setGraphFetchForTests } from "../src/lib/meta/graph";
import { finishSignIn, linkAsset, listAttempts, listLinks, setModules, testAsset, unlinkAsset } from "../src/lib/meta/links";
import { deletionStatus } from "../src/lib/meta/signed-request";
import { POST as deletion } from "../src/app/api/meta/deletion/route";
import { POST as deauthorize } from "../src/app/api/meta/deauthorize/route";

const app = appDb();
const owner = ownerDb();
const SECRET = "0123456789abcdef0123456789abcdef", APP = "123456789";
const boss = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
const other = { ...boss, userId: "boss2", companyId: OTHER_CO } as const;
const agent = { ...boss, userId: "ali", role: "agent" } as const;
const ALL = ["pages_show_list", "pages_read_engagement", "business_management", "pages_messaging", "pages_manage_metadata", "instagram_basic", "instagram_manage_messages"];

/** A small Meta: what was called, and what it answers. */
let calls: { method: string; path: string; q: URLSearchParams; auth: string | null }[] = [];
let scopes: string[] = ALL;
let user = "900", down: number | null = null, valid = true, type = "SYSTEM_USER";
/** What the chosen portfolio lets us see; null = Meta names no asset. */
let pages: string[] = ["11"], named: { page: string[]; instagram: string[] } | null = null, unreadable: string[] = [];
const subs = new Map<string, string[]>();
const fake = (async (input: URL, init: RequestInit) => {
  const u = new URL(input), path = u.pathname.replace("/v27.0", ""), method = init.method!;
  calls.push({ method, path, q: u.searchParams, auth: new Headers(init.headers).get("authorization") });
  const fail = (code: number, status = 400) => Response.json({ error: { code, message: "token EAAB-secret leaked here" } }, { status });
  if (down) return fail(down, 500);
  if (path === "/oauth/access_token") return u.searchParams.get("fb_exchange_token") ? Response.json({ access_token: `LONG-${user}` }) : u.searchParams.get("code") === "good" ? Response.json({ access_token: `BIZ-${user}` }) : fail(100);
  if (path === "/debug_token") return Response.json({ data: { app_id: APP, is_valid: valid, user_id: user, type, scopes, expires_at: 0, granular_scopes: scopes.map((scope) => ({ scope, ...(named && scope !== "business_management" ? { target_ids: scope.startsWith("pages") ? named.page : named.instagram } : {}) })) } });
  const account = { id: "22", username: "alnoor" }, page = (id: string) => ({ id, name: id === "11" ? "متجر النور" : `صفحة ${id}`, picture: { data: { url: "https://cdn.test/p.jpg" } }, ...(id === "11" ? { instagram_business_account: account } : {}) });
  if (path === "/me") return type === "SYSTEM_USER" ? Response.json({ id: user, client_business_id: "7001" }) : fail(100);
  if (path === "/7001") return Response.json({ id: "7001", name: "محفظة المالك" });
  // As Meta does: pages a portfolio owns are left out without business_management.
  if (path === "/me/accounts") return Response.json({ data: scopes.includes("business_management") ? pages.map(page) : [] });
  if (path === "/me/assigned_pages") return Response.json({ data: [] });
  const m = /^\/(\d+)(\/subscribed_apps)?$/.exec(path)!;
  if (m[2]) {
    if (method === "POST") subs.set(m[1], u.searchParams.get("subscribed_fields")!.split(","));
    if (method === "DELETE") subs.delete(m[1]);
    return Response.json(method === "GET" ? { data: subs.has(m[1]) ? [{ id: APP, subscribed_fields: subs.get(m[1]) }] : [] } : { success: true });
  }
  if (unreadable.includes(m[1])) return Response.json({ error: { code: 200, error_subcode: 33, fbtrace_id: "Atrace_1", message: "token EAAB-secret leaked here" } }, { status: 403 });
  if (u.searchParams.get("fields") === "access_token") return Response.json({ id: m[1], access_token: `PAGE-${m[1]}` });
  return Response.json(m[1] === "22" ? account : page(m[1]));
}) as unknown as typeof fetch;

beforeAll(() => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef";
  process.env.BETTER_AUTH_URL = "https://app.test";
  setGraphFetchForTests(fake);
});
beforeEach(async () => {
  await resetData(owner.pool);
  await owner.pool.query(`DELETE FROM meta_deletion; DELETE FROM platform_setting WHERE key = 'meta_app'`);
  calls = []; scopes = ALL; user = "900"; down = null; valid = true; type = "SYSTEM_USER"; pages = ["11"]; named = { page: ["11"], instagram: ["22"] }; unreadable = []; subs.clear();
  await saveMetaApp({ appId: APP, secret: SECRET, graphVersion: "v27.0", testers: [CO, OTHER_CO], configs: { messages: "55555" } });
});
afterAll(async () => {
  setGraphFetchForTests(null);
  delete process.env.BETTER_AUTH_URL;
  await owner.pool.query(`DELETE FROM platform_setting WHERE key = 'meta_app'`);
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});
const signIn = (a: Actor = boss) => finishSignIn(a, "good", "https://app.test/api/meta/callback");
const q = async (text: string, v: unknown[] = []) => (await owner.pool.query(text, v)).rows;

describe("who sees it", () => {
  it("shows nowhere until the platform's Meta app is saved, then follows the package", async () => {
    const { featuresOf } = await import("../src/lib/platform/rollout");
    const { getDb } = await import("../src/db/client");
    expect((await featuresOf(getDb(), CO)).meta).not.toBe(false);
    await owner.pool.query(`DELETE FROM platform_setting WHERE key = 'meta_app'`);
    expect((await featuresOf(getDb(), CO)).meta).toBe(false);
  });
});

describe("signing in and linking", () => {
  it("offers what was shared, links it as a channel, listens, and leaves no token anywhere readable", async () => {
    const c = await signIn();
    expect(c.assets).toBe(2);
    const page = await linkAsset(boss, c.id, "page", "11", ["messages"]);
    await linkAsset(boss, c.id, "instagram", "22", ["messages"]);
    expect((await q(`SELECT type::text, label, status FROM whatsapp_number ORDER BY type::text`))).toEqual([{ type: "instagram", label: "@alnoor", status: "connected" }, { type: "messenger", label: "متجر النور", status: "connected" }]);
    expect(subs.get("11")).toContain("messages");
    expect(subs.get("11")).not.toContain("feed"); // comments were not chosen
    const dump = JSON.stringify([await q(`SELECT * FROM meta_connection`), await q(`SELECT * FROM meta_asset`), await q(`SELECT * FROM audit_log`), await listLinks(boss)]);
    expect(dump).not.toMatch(/BIZ-900|PAGE-11/);
    // Tokens never travel in an address, and each call carries the proof.
    const sub = calls.find((x) => x.path === "/11/subscribed_apps")!;
    expect(sub.auth).toBe("Bearer PAGE-11");
    expect(sub.q.get("access_token")).toBeNull();
    expect(sub.q.get("appsecret_proof")).toBe(createHmac("sha256", SECRET).update("PAGE-11").digest("hex"));
    expect((await q(`SELECT action, actor_user_id FROM audit_log WHERE entity_id = $1`, [page]))).toEqual([{ action: "meta.linked", actor_user_id: "boss" }]);
  });

  it("refuses the second company with a clear reason, and changes nothing there", async () => {
    const mine = await signIn();
    await linkAsset(boss, mine.id, "page", "11", ["messages"]);
    const theirs = await signIn(other);
    await expect(linkAsset(other, theirs.id, "page", "11", ["messages"])).rejects.toThrow("taken");
    expect(await q(`SELECT 1 FROM whatsapp_number WHERE company_id = $1`, [OTHER_CO])).toHaveLength(0);
    expect((await listLinks(other)).assets).toHaveLength(0);
    // Nor can they use our sign-in or our link by its id.
    await expect(linkAsset(other, mine.id, "instagram", "22", ["messages"])).rejects.toThrow("not_shared");
    await expect(unlinkAsset(other, (await listLinks(boss)).assets[0].id)).rejects.toThrow("not found");
  });

  it("links only what Meta said was shared, only approved modules, only with their permissions, only for admins", async () => {
    const c = await signIn();
    await expect(linkAsset(boss, c.id, "page", "99", ["messages"])).rejects.toThrow("not_shared");
    await expect(linkAsset(boss, c.id, "page", "11", ["comments"])).rejects.toThrow("permission_missing");
    await expect(linkAsset(agent, c.id, "page", "11", ["messages"])).rejects.toThrow("forbidden");
    await expect(listLinks(agent)).rejects.toThrow("forbidden");
    await saveMetaApp({ appId: APP, graphVersion: "v27.0", testers: [] });
    await expect(linkAsset(boss, c.id, "page", "11", ["messages"])).rejects.toThrow("waiting_approval");
  });

  it("when Meta refuses, nothing here says it is linked", async () => {
    const c = await signIn();
    const real = subs.set;
    subs.set = () => { throw new Error("network"); };
    await expect(linkAsset(boss, c.id, "page", "11", ["messages"])).rejects.toBeInstanceOf(MetaError);
    subs.set = real;
    expect((await listLinks(boss)).assets).toHaveLength(0);
    expect(await q(`SELECT 1 FROM whatsapp_number`)).toHaveLength(0);
  });

  it("an error from Meta never carries its words", async () => {
    down = 2;
    const e = await signIn().catch((x: Error) => x);
    expect(String(e)).toContain("temporary");
    expect(String(e)).not.toContain("EAAB");
  });
});

describe("pages of any portfolio (order 2027-01-02)", () => {
  it("Meta names no assets: that means all of them, and they are offered and linked", async () => {
    named = null;
    pages = ["11", "12"];
    const c = await signIn();
    expect((await listLinks(boss)).connections[0].available.map((x) => `${x.kind}:${x.id}`)).toEqual(["page:11", "instagram:22", "page:12"]);
    await linkAsset(boss, c.id, "page", "12", ["messages"]);
    expect((await listAttempts(boss))[0]).toMatchObject({ outcome: "ok", access: "portfolio", portfolio: { id: "7001", name: "محفظة المالك" }, named: { page: { ids: [], all: true } }, rejected: [], missing: [], failed: [] });
  });
  it("a page Meta names but leaves out of its list is asked for by itself", async () => {
    pages = [];
    expect((await signIn()).assets).toBe(2);
  });
  it("the login setup lacks business_management: said so, with what to add", async () => {
    named = null;
    scopes = ALL.filter((x) => x !== "business_management");
    expect((await signIn()).assets).toBe(0);
    expect((await listAttempts(boss))[0]).toMatchObject({ outcome: "portfolio_permission", missing: ["business_management"], received: [] });
  });
  it("Meta refuses a chosen page: its code is kept, its words are not", async () => {
    pages = [];
    unreadable = ["11", "22"];
    expect((await signIn()).assets).toBe(0);
    const [a] = await listAttempts(boss);
    expect(a.outcome).toBe("refused");
    expect(a.rejected).toEqual([{ kind: "page", id: "11", name: null, reason: "refused", code: { kind: "permission", code: 200, subcode: 33, trace: "Atrace_1" } }, { kind: "instagram", id: "22", name: null, reason: "refused", code: expect.anything() }]);
  });
  it("nothing ticked, and an account without its page, each get their own reason", async () => {
    named = null;
    pages = [];
    await signIn();
    expect((await listAttempts(boss))[0].outcome).toBe("nothing_shared");
    named = { page: [], instagram: ["22"] };
    await signIn();
    expect((await listAttempts(boss))[0].rejected).toMatchObject([{ kind: "instagram", id: "22", reason: "no_page" }]);
    named = { page: ["12"], instagram: ["22"] };
    pages = ["11", "12"];
    await signIn();
    expect((await listAttempts(boss))[0]).toMatchObject({ received: [{ kind: "page", id: "12" }], rejected: [{ id: "11", reason: "not_chosen" }, { id: "22", reason: "no_page" }] });
  });
  it("a sign-in that stops half way is recorded too, without any secret, and only for its own company's admins", async () => {
    down = 2;
    await signIn().catch(() => null);
    down = null;
    await expect(finishSignIn(boss, "bad", "https://app.test/api/meta/callback")).rejects.toBeInstanceOf(MetaError);
    expect((await listAttempts(boss)).map((a) => a.outcome)).toEqual(["code", "temporary"]);
    await signIn();
    expect(JSON.stringify(await q(`SELECT data FROM audit_log`))).not.toMatch(/BIZ-|LONG-|PAGE-|EAAB|0123456789abcdef/);
    expect(await listAttempts(other)).toEqual([]);
    await expect(listAttempts(agent)).rejects.toThrow("forbidden");
  });
  it("a person's short sign-in is exchanged for a lasting one before page tokens are taken from it", async () => {
    type = "USER";
    const c = await signIn();
    await linkAsset(boss, c.id, "page", "11", ["messages"]);
    expect(calls.find((x) => x.path === "/11" && x.q.get("fields") === "access_token")!.auth).toBe("Bearer LONG-900");
    expect((await listAttempts(boss))[0]).toMatchObject({ access: "person", portfolio: null });
  });
  it("Instagram is subscribed through its page with the page's token, and neither link silences the other", async () => {
    scopes = [...ALL, "instagram_manage_comments"];
    const c = await signIn();
    const ig = await linkAsset(boss, c.id, "instagram", "22", ["messages", "comments"]);
    expect(subs.has("22")).toBe(false);
    expect(subs.get("11")).toEqual(["messages", "feed"]);
    expect(calls.find((x) => x.path === "/11/subscribed_apps")!.auth).toBe("Bearer PAGE-11");
    const page = await linkAsset(boss, c.id, "page", "11", ["messages"]);
    expect(subs.get("11")).toEqual(expect.arrayContaining(["feed", "message_reads"]));
    expect((await testAsset(boss, ig)).ok).toBe(true);
    await unlinkAsset(boss, page);
    expect(subs.get("11")).toEqual(["messages", "feed"]);
    await unlinkAsset(boss, ig);
    expect(subs.has("11")).toBe(false);
  });
});

describe("switching, testing, breaking and renewing", () => {
  const linkPage = async () => { const c = await signIn(); return linkAsset(boss, c.id, "page", "11", ["messages"]); };

  it("a wider sign-in adds the permission; modules switch on and off", async () => {
    const id = await linkPage();
    await expect(setModules(boss, id, ["messages", "comments"])).rejects.toThrow("permission_missing");
    scopes = [...ALL, "pages_read_user_content", "pages_manage_engagement"];
    await signIn();
    await setModules(boss, id, ["messages", "comments"]);
    expect(subs.get("11")).toContain("feed");
    await setModules(boss, id, []);
    expect(subs.has("11")).toBe(false);
    expect((await q(`SELECT data FROM audit_log WHERE action = 'meta.modules' ORDER BY id DESC LIMIT 1`))[0].data).toEqual({ before: ["messages", "comments"], after: [] });
  });

  it("the test finds a dead link and says so; a slow Meta does not break it; signing in again repairs it with its chats", async () => {
    const id = await linkPage();
    expect(await testAsset(boss, id)).toEqual({ ok: true, token: true, permissions: [], listening: true });
    down = 2;
    await expect(testAsset(boss, id)).rejects.toThrow("try_later");
    down = null;
    expect((await listLinks(boss)).assets[0].status).toBe("connected");
    valid = false;
    expect((await testAsset(boss, id)).token).toBe(false);
    expect((await listLinks(boss)).assets[0]).toMatchObject({ status: "broken", lastError: "token:190" });
    const [before] = await q(`SELECT id, status FROM whatsapp_number`);
    expect(before.status).toBe("disconnected");
    valid = true;
    await signIn();
    expect((await listLinks(boss)).assets[0].status).toBe("connected");
    expect(await q(`SELECT id, status FROM whatsapp_number`)).toEqual([{ id: before.id, status: "connected" }]);
    expect((await testAsset(boss, id)).ok).toBe(true); // renewed with the page's token
  });

  it("unlinking wipes the tokens, keeps the channel and its history, and linking again continues it", async () => {
    const id = await linkPage();
    const [n] = await q(`SELECT id FROM whatsapp_number`);
    await unlinkAsset(boss, id);
    expect((await q(`SELECT status, token_sealed FROM meta_asset`))).toEqual([{ status: "unlinked", token_sealed: null }]);
    expect((await q(`SELECT status, token_sealed FROM meta_connection`))).toEqual([{ status: "removed", token_sealed: null }]);
    expect((await q(`SELECT app.company_of_meta('page', '11') c`))[0].c).toBeNull();
    expect((await q(`SELECT status FROM whatsapp_number`))[0].status).toBe("disconnected");
    await linkPage();
    expect(await q(`SELECT id, status FROM whatsapp_number`)).toEqual([{ id: n.id, status: "connected" }]);
    // Freed, it can go to another company, without our history.
    await unlinkAsset(boss, (await listLinks(boss)).assets[0].id);
    const c = await signIn(other);
    await linkAsset(other, c.id, "page", "11", ["messages"]);
    expect((await q(`SELECT id FROM whatsapp_number WHERE company_id = $1`, [OTHER_CO]))[0].id).not.toBe(n.id);
  });
});

describe("a person leaves at Meta", () => {
  const signed = (uid: string, secret = SECRET) => {
    const p = Buffer.from(JSON.stringify({ algorithm: "HMAC-SHA256", user_id: uid })).toString("base64url");
    return new Request("https://app.test/x", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ signed_request: `${createHmac("sha256", secret).update(p).digest("base64url")}.${p}` }) });
  };
  it("a forged request does nothing; a genuine one stops the links, wipes them and gives a page to check", async () => {
    const c = await signIn();
    await linkAsset(boss, c.id, "page", "11", ["messages"]);
    expect((await deletion(signed("900", "f".repeat(32)))).status).toBe(401);
    expect((await deauthorize(new Request("https://app.test/x", { method: "POST", body: "" }))).status).toBe(401);
    expect((await listLinks(boss)).assets).toHaveLength(1);
    const r = (await (await deletion(signed("900"))).json()) as { url: string; confirmation_code: string };
    expect(r.url).toBe(`https://app.test/legal/data-deletion?code=${r.confirmation_code}`);
    expect((await deletionStatus(r.confirmation_code))?.removed).toBe(1);
    expect(await q(`SELECT token_sealed, meta_user_name, connected_by FROM meta_connection`)).toEqual([{ token_sealed: null, meta_user_name: null, connected_by: null }]);
    expect((await q(`SELECT company_id FROM audit_log WHERE action = 'meta.removed_at_meta'`))).toEqual([{ company_id: CO }]);
    expect(JSON.stringify(await q(`SELECT * FROM meta_deletion`))).not.toContain('"900"');
    expect(await deletionStatus("nope")).toBeNull();
  });
  it("no one inside a company can call it", async () => {
    const { withActor } = await import("../src/db/client");
    await expect(withActor(boss, (tx) => tx.execute(`SELECT app.meta_forget('900', 'x')`), app.db)).rejects.toThrow();
  });
});
