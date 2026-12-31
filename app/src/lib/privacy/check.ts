import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb, withActor, withSystem, type Actor, type Db } from "@/db/client";
import * as s from "@/db/schema";
import { featuresOf } from "@/lib/platform/rollout";
import { readPlatform, writePlatform } from "@/lib/platform/kv";
import { sendMail } from "@/lib/mail/mailer";
import { accessList, actorFor } from "./access";

/**
 * The daily privacy check, on the real data. It takes each employee's identity in turn, asks the database what
 * they can read, and compares it with what they are entitled to, worked out here a second time from the plain
 * facts (owner, follower, live numbers, permissions). The two are written separately on purpose: a mistake in the
 * database's rules (like the old-chats gap of 2026-12-31) shows up as a difference. Counts only; no content is read.
 */
export type Leak = { company: string; companyId: string; person: string; what: "chats" | "customers" | "cards" | "finance" | "other_company"; n: number };
export type PrivacyReport = { at: string; companies: number; people: number; leaks: Leak[]; failed: string[]; ms: number };
type Stored = PrivacyReport & { alertedOn?: string };
const KEY = "privacy_check";

const arr = (ids: string[]) => sql`${`{${ids.join(",")}}`}::uuid[]`;

async function visible(a: Actor, db: Db) {
  return withActor(a, async (tx) => {
    const ids = async (q: ReturnType<typeof sql>) => (await tx.execute<{ ids: string[] | null }>(q)).rows[0]?.ids ?? [];
    const [foreign] = (await tx.execute<{ n: number }>(sql`SELECT (
        (SELECT count(*) FROM contact WHERE company_id <> ${a.companyId}::uuid) + (SELECT count(*) FROM conversation WHERE company_id <> ${a.companyId}::uuid)
      + (SELECT count(*) FROM work_item WHERE company_id <> ${a.companyId}::uuid) + (SELECT count(*) FROM fin_doc WHERE company_id <> ${a.companyId}::uuid)
      + (SELECT count(*) FROM whatsapp_number WHERE company_id <> ${a.companyId}::uuid) + (SELECT count(*) FROM form_submission WHERE company_id <> ${a.companyId}::uuid)
      + (SELECT count(*) FROM "user" WHERE company_id <> ${a.companyId}::uuid AND id <> ${a.kind === "user" ? a.userId : ""}))::int AS n`)).rows;
    if (a.kind === "user" && a.role !== "agent") return { foreign: foreign.n, chats: [], customers: [], cards: [], finance: [] };
    return {
      foreign: foreign.n,
      chats: await ids(sql`SELECT array_agg(id::text) ids FROM conversation`),
      customers: await ids(sql`SELECT array_agg(id::text) ids FROM contact`),
      cards: await ids(sql`SELECT array_agg(id::text) ids FROM work_item`),
      finance: await ids(sql`SELECT array_agg(id::text) ids FROM fin_doc`),
    };
  }, db);
}

/** How many of the rows an employee can read they are NOT entitled to. */
async function excess(a: Extract<Actor, { kind: "user" }>, v: Awaited<ReturnType<typeof visible>>, db: Db) {
  const me = a.userId, all = !!a.seeAll, chats = !!a.allChats;
  return withSystem(a.companyId, async (tx) => (await tx.execute<{ chats: number; customers: number; cards: number; finance: number }>(sql`
    WITH mine AS (SELECT n.id FROM whatsapp_number n WHERE n.status <> 'archive' AND NOT n.is_history
                    AND (n.owner_user_id = ${me} OR n.id IN (SELECT number_id FROM number_handler WHERE user_id = ${me}))),
      on_mine AS (SELECT DISTINCT cv.contact_id FROM conversation cv WHERE cv.number_id IN (SELECT id FROM mine)),
      person AS (SELECT c.id FROM contact c WHERE c.owner_user_id = ${me} UNION SELECT contact_id FROM contact_follower WHERE user_id = ${me}),
      customer AS (SELECT id FROM person UNION SELECT c.id FROM contact c JOIN on_mine o ON o.contact_id = c.id WHERE c.is_group OR ${chats})
    SELECT
      (SELECT count(*)::int FROM conversation cv JOIN contact c ON c.id = cv.contact_id WHERE cv.id = ANY(${arr(v.chats)}) AND NOT (
          coalesce(c.owner_user_id = ${me}, false)
          OR (c.is_group AND cv.number_id IN (SELECT id FROM mine))
          OR (${chats} AND NOT c.is_group AND c.id IN (SELECT contact_id FROM on_mine)))) AS chats,
      (SELECT count(*)::int FROM contact c WHERE c.id = ANY(${arr(v.customers)}) AND NOT (${all} OR c.id IN (SELECT id FROM customer))) AS customers,
      (SELECT count(*)::int FROM work_item w WHERE w.id = ANY(${arr(v.cards)}) AND NOT (${all} OR w.contact_id IN (SELECT id FROM person))) AS cards,
      (SELECT count(*)::int FROM fin_doc d WHERE d.id = ANY(${arr(v.finance)}) AND NOT (${all} OR ${a.fin === "all"}
          OR coalesce(CASE WHEN d.contact_id IS NULL THEN d.created_by = ${me} ELSE d.contact_id IN (SELECT id FROM customer) END, false))) AS finance`)).rows[0], db);
}

export async function checkCompany(c: { id: string; name: string }, db: Db = getDb()) {
  const features = await featuresOf(db, c.id);
  const people = await withSystem(c.id, (tx) => tx.select({ id: s.user.id, name: s.user.name, role: s.user.role, permissions: s.user.permissions }).from(s.user).where(and(eq(s.user.companyId, c.id), eq(s.user.active, true))), db);
  const leaks: Leak[] = [];
  for (const p of people) {
    const a = actorFor(p, c.id, features) as Extract<Actor, { kind: "user" }>;
    const v = await visible(a, db);
    const add = (what: Leak["what"], n: number) => n > 0 && leaks.push({ company: c.name, companyId: c.id, person: p.name, what, n });
    add("other_company", v.foreign);
    if (a.role !== "agent") continue;
    const x = await excess(a, v, db);
    add("chats", x.chats);
    add("customers", x.customers);
    add("cards", x.cards);
    add("finance", x.finance);
  }
  return { people: people.length, leaks };
}

let running = false;
/** All live companies, one after the other. A difference is stored, logged and mailed to the platform's admins at once. */
export async function runPrivacyCheck(db: Db = getDb(), now = new Date()): Promise<PrivacyReport | null> {
  if (running) return null;
  running = true;
  try {
    const t0 = Date.now();
    const companies = await db.select({ id: s.company.id, name: s.company.name }).from(s.company).where(and(inArray(s.company.status, ["active", "trial"]), eq(s.company.isDemo, false))).orderBy(s.company.name);
    const r: PrivacyReport = { at: now.toISOString(), companies: companies.length, people: 0, leaks: [], failed: [], ms: 0 };
    for (const c of companies) {
      try {
        const x = await checkCompany(c, db);
        r.people += x.people;
        r.leaks.push(...x.leaks);
      } catch (e) {
        r.failed.push(c.name);
        console.error(`privacy check failed for ${c.id}`, e instanceof Error ? e.message : e);
      }
    }
    r.ms = Date.now() - t0;
    const before = await readPlatform<Stored>(KEY, db);
    const day = r.at.slice(0, 10);
    const bad = r.leaks.length > 0 || r.failed.length > 0;
    const alert = bad && before?.alertedOn !== day;
    await writePlatform(KEY, { ...r, alertedOn: alert ? day : before?.alertedOn }, db);
    if (r.leaks.length) console.error(`PRIVACY: ${r.leaks.length} differences: ${JSON.stringify(r.leaks.map((l) => ({ company: l.companyId, what: l.what, n: l.n })))}`);
    if (alert) await tellAdmins(r, db);
    return r;
  } finally {
    running = false;
  }
}

const WHAT: Record<Leak["what"], string> = { chats: "محادثات", customers: "عملاء", cards: "بطاقات", finance: "مستندات مالية", other_company: "بيانات شركة أخرى" };
async function tellAdmins(r: PrivacyReport, db: Db) {
  const admins = await db.select({ email: s.user.email }).from(s.user).where(and(eq(s.user.platformRole, "admin"), eq(s.user.active, true)));
  const lines = [
    ...r.leaks.slice(0, 50).map((l) => `${l.company}: ${l.person} يستطيع قراءة ${l.n} ${WHAT[l.what]} ليست من حقه.`),
    ...r.failed.map((c) => `${c}: لم يكتمل الفحص.`),
  ];
  const text = `فحص الخصوصية وجد ما يحتاج انتباهك:\n\n${lines.join("\n")}\n\nالتفاصيل في لوحة المنصة ← الخصوصية.`;
  const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.7">${text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br>")}</div>`;
  for (const a of admins) await sendMail({ to: a.email, subject: "DT-CRM: تنبيه خصوصية", text, html, kind: "privacy" }, { db }).catch((e) => console.error("privacy alert not sent", e instanceof Error ? e.message : e));
}

export const lastPrivacyCheck = (db: Db = getDb()) => readPlatform<Stored>(KEY, db);

/** Per company: who reads what (for the platform's admin: names of staff, never customers or chats). */
export async function accessByCompany(db: Db = getDb()) {
  const companies = await db.select({ id: s.company.id, name: s.company.name }).from(s.company).where(and(inArray(s.company.status, ["active", "trial"]), eq(s.company.isDemo, false))).orderBy(s.company.name);
  const out = [];
  for (const c of companies) out.push({ ...c, people: await withSystem(c.id, async (tx) => accessList(tx, c.id, await featuresOf(tx, c.id)), db) });
  return out;
}
