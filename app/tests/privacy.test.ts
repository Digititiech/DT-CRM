import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appDb, CO, OTHER_CO, ownerDb, resetData } from "./helpers";
import { getPool, withActor, type Actor } from "../src/db/client";
import * as s from "../src/db/schema";
import { getThread } from "../src/lib/inbox/service";
import { listDocs, listPayments } from "../src/lib/finance/service";
import { financeReport } from "../src/lib/finance/reports";
import { chatAccess } from "../src/lib/privacy/access";
import { checkCompany, lastPrivacyCheck, runPrivacyCheck } from "../src/lib/privacy/check";
import { chatViews } from "../src/lib/privacy/log";
import { PUBLIC, RULE, TABLES, TRUSTED_FUNCTIONS } from "../src/lib/privacy/registry";
import { PRESETS } from "../src/lib/permissions/features";

const app = appDb();
const owner = ownerDb();
const co = { id: CO, name: "شركة" };
const boss = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
const agent = (userId: string, o: object = {}) => ({ kind: "user", userId, role: "agent", companyId: CO, ...o }) as Actor;
const id: Record<string, string> = {};

beforeAll(() => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
});
beforeEach(async () => {
  await resetData(owner.pool);
  await owner.pool.query(`DELETE FROM platform_setting WHERE key = 'privacy_check'`);
  const person = (pid: string, role: "admin" | "agent", permissions: object = {}, companyId = CO) => owner.db.insert(s.user).values({ id: pid, name: pid, email: `${pid}@x.test`, role, permissions, companyId } as never);
  await person("boss", "admin");
  await person("ali", "agent");
  await person("sara", "agent");
  await person("cs", "agent", PRESETS.customer_service);
  await person("acc", "agent", PRESETS.accounts);
  await person("other", "agent", {}, OTHER_CO);
  const num = async (k: string, o: object) => (id[k] = (await owner.db.insert(s.whatsappNumber).values({ companyId: CO, label: k, type: "sales", status: "connected", ...o } as never).returning())[0].id);
  await num("nAli", { phone: "971500000001", ownerUserId: "ali" });
  await num("nSara", { phone: "971500000002", ownerUserId: "sara" });
  await num("nCs", { phone: "971500000003" });
  await num("old", { status: "archive", isHistory: true });
  await owner.db.insert(s.numberHandler).values({ companyId: CO, numberId: id.nCs, userId: "cs" });
  const customer = async (k: string, phone: string, o: object = {}) => (id[k] = (await owner.db.insert(s.contact).values({ companyId: CO, phone, name: k, ...o } as never).returning())[0].id);
  const chat = async (k: string, contact: string, number: string) => {
    const [c] = await owner.db.insert(s.conversation).values({ companyId: CO, contactId: id[contact], numberId: id[number] }).returning();
    id[k] = c.id;
    await owner.db.insert(s.message).values({ companyId: CO, conversationId: c.id, direction: "in", kind: "text", body: k } as never);
  };
  await customer("aliC", "971509000001", { ownerUserId: "ali" });
  await customer("saraC", "971509000002", { ownerUserId: "sara" });
  await customer("free", "971509000003");
  await customer("group", "1203@g.us", { isGroup: true });
  await customer("oldGroup", "1204@g.us", { isGroup: true });
  await chat("ali.live", "aliC", "nAli");
  await chat("ali.old", "aliC", "old");
  await chat("sara.live", "saraC", "nSara");
  await chat("sara.old", "saraC", "old");
  await chat("sara.cs", "saraC", "nCs");
  await chat("free.live", "free", "nAli");
  await chat("group.ali", "group", "nAli");
  await chat("group.old", "oldGroup", "old");
  const doc = (contact: string | null, by: string) => owner.db.insert(s.finDoc).values({ companyId: CO, kind: "invoice", status: "issued", contactId: contact && id[contact], createdBy: by, publicToken: `${contact}-${by}`, total: "10" } as never);
  await doc("aliC", "boss");
  await doc("saraC", "boss");
  await doc(null, "sara");
});
afterAll(async () => {
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

const reads = async (a: Actor) => (await withActor(a, (tx) => tx.select({ b: s.message.body }).from(s.message), app.db)).map((x) => x.b).sort();
const actorOfPerson = async (pid: string) => {
  const { actorFor } = await import("../src/lib/privacy/access");
  const [u] = await owner.db.select().from(s.user).where(eq(s.user.id, pid));
  return actorFor({ id: pid, role: u.role!, permissions: u.permissions }, CO, {});
};

describe("who reads which chats", () => {
  it("exactly their own, person by person", async () => {
    expect(await reads(await actorOfPerson("ali"))).toEqual(["ali.live", "ali.old", "group.ali"]);
    expect(await reads(await actorOfPerson("sara"))).toEqual(["sara.cs", "sara.live", "sara.old"]);
    expect(await reads(await actorOfPerson("cs"))).toEqual(["sara.cs", "sara.live", "sara.old"]); // Sara's customer wrote to the service number
    expect(await reads(await actorOfPerson("acc"))).toEqual([]);
    expect(await reads({ kind: "user", userId: "other", role: "agent", companyId: OTHER_CO, seeAll: true, allChats: true })).toEqual([]);
    expect((await reads(boss)).length).toBe(8);
  });
  it("the access words match", () => {
    expect([chatAccess({ role: "admin", permissions: {} }, {}), chatAccess({ role: "agent", permissions: PRESETS.customer_service }, {}), chatAccess({ role: "agent", permissions: {} }, {})]).toEqual(["all", "numbers", "own"]);
    expect(chatAccess({ role: "agent", permissions: { contacts: { level: "read" } } }, {})).toBe("none");
  });
});

describe("finance", () => {
  it("an employee sees their customers' documents and what they made; accounts staff and managers see the books", async () => {
    const n = async (a: Actor) => (await listDocs(a, { kind: "invoice" })).length;
    expect([await n(await actorOfPerson("ali")), await n(await actorOfPerson("sara")), await n(await actorOfPerson("acc")), await n(boss)]).toEqual([1, 2, 3, 3]);
    expect(await n(agent("ali", { fin: "all" }))).toBe(3);
    expect(await n(agent("ali", { fin: "expenses" }))).toBe(1);
    expect(await listPayments(await actorOfPerson("ali"))).toEqual([]);
    await expect(financeReport(await actorOfPerson("ali"), { from: "2026-01-01", to: "2026-12-31" })).rejects.toThrow("forbidden");
  });
});

describe("the daily check", () => {
  it("finds nothing when all is right, and is kept for the platform page", async () => {
    expect(await checkCompany(co, app.db)).toEqual({ people: 5, leaks: [] });
    const r = (await runPrivacyCheck(app.db))!;
    expect(r.leaks).toEqual([]);
    expect(r.failed).toEqual([]);
    expect((await lastPrivacyCheck(app.db))?.at).toBe(r.at);
  });
  it("catches the old-chats gap of 2026-12-31 if it ever comes back", async () => {
    const def = (await owner.pool.query(`SELECT pg_get_functiondef('app.agent_uses_number(uuid)'::regprocedure) d`)).rows[0].d as string;
    await owner.pool.query(def.replace("n.status <> 'archive'", "true").replace("n.owner_user_id = app.uid()", "n.owner_user_id = app.uid() OR n.status = 'archive'"));
    try {
      const { leaks } = await checkCompany(co, app.db);
      expect(leaks.filter((l) => l.what === "chats").map((l) => [l.person, l.n]).sort()).toEqual([["acc", 1], ["ali", 1], ["cs", 2], ["sara", 1]]);
    } finally {
      await owner.pool.query(def);
    }
    expect((await checkCompany(co, app.db)).leaks).toEqual([]);
  });
  it("catches a rule opened by mistake on customers, cards, finance or between companies", async () => {
    for (const [table, what] of [["contact", "customers"], ["fin_doc", "finance"]] as const) {
      await owner.pool.query(`CREATE POLICY oops ON ${table} FOR SELECT USING (true)`);
      try {
        expect((await checkCompany(co, app.db)).leaks.some((l) => l.what === what && l.person === "ali")).toBe(true);
        await owner.pool.query(`INSERT INTO contact (company_id, phone) VALUES ($1, '971500009999') ON CONFLICT DO NOTHING`, [OTHER_CO]);
        if (table === "contact") expect((await checkCompany(co, app.db)).leaks.some((l) => l.what === "other_company" && l.person === "boss")).toBe(true);
      } finally {
        await owner.pool.query(`DROP POLICY oops ON ${table}`);
      }
    }
  });
});

describe("the viewing log", () => {
  it("records whoever opens another's chat, once a day; never the responsible; employees can't read it", async () => {
    await getThread(boss, id["ali.live"]);
    await getThread(boss, id["ali.old"]);
    await getThread(await actorOfPerson("cs"), id["sara.cs"]);
    await getThread(await actorOfPerson("ali"), id["ali.live"]);
    await getThread(await actorOfPerson("ali"), id["group.ali"]);
    expect((await chatViews(boss)).map((v) => [v.actor, v.customer, v.owner])).toEqual([["cs", "saraC", "sara"], ["boss", "aliC", "ali"]]);
    expect(await chatViews(boss, { userId: "cs" })).toHaveLength(1);
    await expect(chatViews(await actorOfPerson("ali"))).rejects.toThrow();
    expect((await withActor(await actorOfPerson("cs"), (tx) => tx.select().from(s.auditLog), app.db)).length).toBe(0);
    await expect(withActor(boss, (tx) => tx.delete(s.auditLog).returning(), app.db)).resolves.toEqual([]);
  });
});

describe("nothing gets in unreviewed", () => {
  it("every table has a class, and its database rules keep to it", async () => {
    const tables = (await owner.pool.query(`SELECT relname, relrowsecurity r FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND relkind = 'r' AND relname NOT LIKE '%drizzle%'`)).rows as { relname: string; r: boolean }[];
    expect(tables.map((t) => t.relname).sort(), "list the new table in src/lib/privacy/registry.ts").toEqual(Object.keys(TABLES).sort());
    const pol = (await owner.pool.query(`SELECT tablename t, policyname p, cmd, regexp_replace(coalesce(qual, ''), '\\s+', ' ', 'g') q, permissive FROM pg_policies WHERE schemaname = 'public'`)).rows as { t: string; p: string; cmd: string; q: string }[];
    for (const t of tables) {
      const cls = TABLES[t.relname];
      if (cls === "platform") {
        // No company identity may read them: no rule at all (reached by the platform's code only) or a rule for "no company role".
        for (const p of pol.filter((x) => x.t === t.relname)) expect(p.q, `${t.relname}.${p.p}`).toMatch(/app\.role\(\) = ''/);
        continue;
      }
      expect(t.r, `${t.relname}: row security is off`).toBe(true);
      for (const p of pol.filter((x) => x.t === t.relname && x.cmd !== "INSERT")) {
        expect(p.q, `${t.relname}.${p.p}: not limited to the company`).toMatch(/app\.cid\(\)|app\.role\(\) = ''/);
        if (/^\(\(app\.role\(\) = ''::text\) AND/.test(p.q)) continue; // sign-in code only: no company identity has an empty role
        expect(p.q, `${t.relname}.${p.p}: does not do what "${cls}" says`).toMatch(new RegExp(`${RULE[cls].source}|^\\(\\(company_id = app\\.cid\\(\\)\\) AND (\\(app\\.role\\(\\) = ANY|app\\.privileged\\(\\))${p.cmd === "DELETE" ? "|app\\.uid\\(\\)" : ""}`)); // or stricter: managers only
      }
    }
  });
  it("the program's database account can't step around the rules", async () => {
    expect((await owner.pool.query(`SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'dtcrm_app'`)).rows).toEqual([{ rolsuper: false, rolbypassrls: false }]);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_roles r ON r.oid = c.relowner WHERE n.nspname = 'public' AND r.rolname = 'dtcrm_app'`)).rows[0].n).toBe(0);
  });
  it("every function with extra rights was reviewed", async () => {
    const f = (await owner.pool.query(`SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE prosecdef AND n.nspname IN ('app', 'public')`)).rows.map((r) => r.proname as string);
    expect([...new Set(f)].sort(), "review the function and list it in src/lib/privacy/registry.ts").toEqual(Object.keys(TRUSTED_FUNCTIONS).sort());
  });
  it("every page, route and action checks who is asking, or is on the public list", () => {
    const guard = /\b(assertFeature|requireFeature|requireAdmin|requireSettings|requirePlatform|platformAdminOnly|requireUser|getSessionUser|assertExtra|requireManager)\b/;
    const open: string[] = [];
    for (const f of execSync("git ls-files -co --exclude-standard src/app", { encoding: "utf8" }).split("\n").filter((x) => /\.tsx?$/.test(x))) {
      const src = readFileSync(f, "utf8");
      const action = /^\s*"use server"/.test(src), route = f.endsWith("/route.ts"), page = f.endsWith("/page.tsx");
      if (!(action || route || page) || PUBLIC.some(([re]) => re.test(f))) continue;
      if (/^src\/app\/api\/v1\//.test(f)) { if (!/\b(api|flowApi)\(/.test(src)) open.push(f); continue; }
      if (/^src\/app\/api\/platform\/v1\//.test(f)) { if (!/platform-api\/router/.test(src)) open.push(f); continue; }
      if (action) {
        // Each exported action, or a helper in the same file that it calls, must hold the check.
        const parts = src.split(/^(?=(?:export )?(?:async )?function |(?:export )?const )/m);
        const name = (p: string) => /^(?:export )?(?:async )?(?:function|const) (\w+)/.exec(p)?.[1];
        const safe = new Set(parts.filter((p) => guard.test(p)).map(name).filter((x): x is string => !!x));
        for (let grew = true; grew; ) { grew = false; for (const p of parts) { const n = name(p); if (n && !safe.has(n) && [...safe].some((h) => new RegExp(`\\b${h}\\(`).test(p.slice(p.indexOf(n) + n.length)))) { safe.add(n); grew = true; } } }
        for (const p of parts) { const n = name(p); if (/^export /.test(p) && n && !safe.has(n)) open.push(`${f} ${n}`); }
      } else if (!guard.test(src) && !/^\s*(export default (async )?function|import)[\s\S]*\bredirect\(/.test(src)) open.push(f);
    }
    expect(open, "add a guard, or list it in PUBLIC with the reason").toEqual([]);
  });
});
