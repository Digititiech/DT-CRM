import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { withActor, type Actor, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { companyDial, getCompanySettings } from "@/lib/settings/company";
import { readDay } from "@/lib/dates";
import { toInternational } from "@/lib/forms/phone";
import { CONTACT_FIELDS_KEY, type FieldDef } from "@/lib/work/defaults";
import { MAX_ROWS, parseCsv } from "./sheet";

export { parseCsv };

const HEAD: Record<string, string> = {
  name: "name", "full name": "name", customer: "name", الاسم: "name", "اسم العميل": "name", "الاسم الكامل": "name",
  phone: "phone", "phone number": "phone", whatsapp: "phone", الهاتف: "phone", "رقم الهاتف": "phone", mobile: "phone", الجوال: "phone", "رقم الجوال": "phone", "رقم الواتساب": "phone", واتساب: "phone",
  email: "email", "e-mail": "email", البريد: "email", "البريد الإلكتروني": "email", الإيميل: "email",
  tags: "tags", الوسوم: "tags", وسوم: "tags",
  owner: "owner", "owner email": "owner", المسؤول: "owner", "بريد المسؤول": "owner",
};
const BASE = ["name", "phone", "email", "tags", "owner"] as const;

/** What to do with customers already in the company. The person chooses; nothing is assumed (order of 2027-01-02, item 9). */
export const DECISIONS = ["skip", "fill", "overwrite"] as const;
export type Decision = (typeof DECISIONS)[number];
/** Why a row was left out, or a value in it. `detail` is the value or the other row. */
export type Reason = "invalid phone" | "no phone" | "repeated in the file" | "already exists" | "invalid email" | "unknown owner" | "unknown choice" | "invalid date" | "invalid number";
export type Issue = { row: number; reason: Reason; detail?: string };
export type ImportResult = { created: number; updated: number; skipped: Issue[]; notes: Issue[] };
export type Target = { key: string; labelAr: string; labelEn: string };

const fieldsOf = async (tx: Tx) => (((await tx.select().from(s.setting).where(eq(s.setting.key, CONTACT_FIELDS_KEY)))[0]?.value ?? []) as FieldDef[]).filter((f) => f.type !== "file");

/** The header row of the downloadable template: fixed columns + the company's customer fields. */
export async function importTemplateHeader(actor: Actor) {
  const fields = await withActor(actor, fieldsOf);
  return ["الاسم", "رقم الهاتف", "البريد الإلكتروني", "الوسوم", "بريد المسؤول", ...fields.map((f) => f.labelAr)];
}

function guess(head: string, fields: FieldDef[]): string | null {
  const h = head.trim().toLowerCase().replace(/\s+/g, " ");
  if (!h) return null;
  if (Object.hasOwn(HEAD, h)) return HEAD[h];
  const f = fields.find((x) => x.labelAr.trim().toLowerCase() === h || x.labelEn.trim().toLowerCase() === h || x.key === h);
  return f ? `custom:${f.key}` : null;
}

/** Headings, the first rows, and which column looks like what: the person corrects it before anything else happens. */
export async function readImport(actor: Actor, rows: string[][]) {
  const at = rows.findIndex((r) => r.some((c) => c.trim()));
  const body = rows.slice(at + 1).filter((r) => r.some((c) => c.trim()));
  if (at < 0 || !body.length) throw new Error("the file has no customers");
  if (body.length > MAX_ROWS) throw new Error("up to 20,000 customers per file");
  const fields = await withActor(actor, fieldsOf);
  const used = new Set<string>();
  const wide = Math.max(...rows.slice(at, at + 50).map((r) => r.length));
  const columns = Array.from({ length: wide }, (_, i) => {
    const g = guess(rows[at][i] ?? "", fields);
    const target = g && !used.has(g) ? g : null;
    if (target) used.add(target);
    return { head: (rows[at][i] ?? "").trim(), sample: body.slice(0, 200).map((r) => r[i]?.trim() ?? "").filter(Boolean).slice(0, 3), target };
  });
  const custom: Target[] = fields.map((f) => ({ key: `custom:${f.key}`, labelAr: f.labelAr, labelEn: f.labelEn }));
  return { total: body.length, columns, custom };
}

type Row = { row: number; phone: string; name: string | null; email: string | null; tags: string[]; owner: string | null; custom: Record<string, unknown> };

/** Reads every row with the chosen columns: what will go in, what is left out, and values that could not be used. */
async function prepare(tx: Tx, actor: Actor, rows: string[][], map: (string | null)[]) {
  const col = (k: string) => map.indexOf(k);
  if (col("phone") < 0) throw new Error("the file needs a phone column");
  const picked = map.filter((m): m is string => !!m);
  if (new Set(picked).size !== picked.length) throw new Error("one column for each piece of data");
  const fields = await fieldsOf(tx);
  const byKey = new Map(fields.map((f) => [`custom:${f.key}`, f]));
  if (picked.some((m) => !(BASE as readonly string[]).includes(m) && !byKey.has(m))) throw new Error("unknown column");
  const dial = await companyDial(tx);
  const at = rows.findIndex((r) => r.some((c) => c.trim()));
  const body = rows.map((r, i) => ({ r, row: i + 1 })).slice(at + 1).filter((x) => x.r.some((c) => c.trim()));
  if (!body.length) throw new Error("the file has no customers");
  if (body.length > MAX_ROWS) throw new Error("up to 20,000 customers per file");
  const val = (r: string[], k: string) => (col(k) < 0 ? "" : (r[col(k)]?.trim() ?? ""));
  const emails = [...new Set(body.map((x) => val(x.r, "owner").toLowerCase()).filter(Boolean))];
  const staff = emails.length ? await tx.select({ id: s.user.id, email: s.user.email, name: s.user.name }).from(s.user).where(eq(s.user.active, true)) : [];
  // An employee's own file: they are the responsible one, as when adding a customer by hand (only managers assign others).
  const own = actor.kind === "user" && actor.role === "agent" ? actor.userId : null;
  const skipped: Issue[] = [], notes: Issue[] = [], good: Row[] = [];
  const seen = new Map<string, number>();
  for (const { r, row } of body) {
    const typed = val(r, "phone");
    const phone = toInternational(typed, dial);
    if (!phone) {
      skipped.push(typed ? { row, reason: "invalid phone", detail: typed.slice(0, 40) } : { row, reason: "no phone" });
      continue;
    }
    if (seen.has(phone)) {
      skipped.push({ row, reason: "repeated in the file", detail: String(seen.get(phone)) });
      continue;
    }
    seen.set(phone, row);
    const mail = val(r, "email").toLowerCase();
    const mailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail);
    if (mail && !mailOk) notes.push({ row, reason: "invalid email", detail: mail.slice(0, 60) });
    const custom: Record<string, unknown> = {};
    map.forEach((m, j) => {
      const f = m ? byKey.get(m) : undefined;
      const v = r[j]?.trim();
      if (!f || !v) return;
      const note = (reason: Reason) => void notes.push({ row, reason, detail: `${f.labelAr}: ${v.slice(0, 60)}` });
      const option = (x: string) => f.options?.find((o) => [o.value, o.labelAr, o.labelEn].some((y) => y.trim().toLowerCase() === x.trim().toLowerCase()))?.value;
      if (f.type === "select") {
        const o = option(v);
        if (o === undefined) note("unknown choice");
        else custom[f.key] = o;
      } else if (f.type === "multiselect") {
        const parts = v.split(/[|،,]/).map((x) => x.trim()).filter(Boolean);
        const found = parts.map(option).filter((x): x is string => x !== undefined);
        if (found.length < parts.length) note("unknown choice");
        if (found.length) custom[f.key] = found;
      } else if (f.type === "number" || f.type === "money") {
        const n = Number(v.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[,\s]/g, "").replace(/[^\d.-]/g, "") || NaN);
        if (Number.isFinite(n)) custom[f.key] = n;
        else note("invalid number");
      } else if (f.type === "date") {
        const d = readDay(v);
        if (d) custom[f.key] = d;
        else note("invalid date");
      } else custom[f.key] = v;
    });
    const asked = val(r, "owner").toLowerCase();
    const person = asked ? staff.find((o) => o.email.toLowerCase() === asked || o.name.trim().toLowerCase() === asked) : undefined;
    if (asked && !person && !own) notes.push({ row, reason: "unknown owner", detail: asked.slice(0, 60) });
    good.push({ row, phone, name: val(r, "name").slice(0, 200) || null, email: mailOk ? mail : null, tags: val(r, "tags").split(/[|،,]/).map((x) => x.trim().slice(0, 60)).filter(Boolean), owner: own ?? person?.id ?? null, custom });
  }
  return { good, skipped, notes };
}

type Known = { id: string; name: string | null; email: string | null; phone: string; custom: unknown; ownerUserId: string | null };

/** Which rows are customers already: by phone (also a second phone kept after a merge), and by email where the company's rule says so. */
async function known(tx: Tx, good: Row[]) {
  const rule = (await getCompanySettings(tx)).customers.duplicateRule;
  const cols = { id: s.contact.id, name: s.contact.name, email: s.contact.email, phone: s.contact.phone, custom: s.contact.custom, ownerUserId: s.contact.ownerUserId };
  const byPhone = new Map<string, Known>(), byEmail = new Map<string, Known>();
  for (let i = 0; i < good.length; i += 1000) {
    const part = good.slice(i, i + 1000);
    const phones = part.map((g) => g.phone);
    for (const c of await tx.select(cols).from(s.contact).where(inArray(s.contact.phone, phones))) byPhone.set(c.phone, c);
    for (const c of await tx.select({ ...cols, other: s.contactPhone.phone }).from(s.contactPhone).innerJoin(s.contact, eq(s.contact.id, s.contactPhone.contactId)).where(inArray(s.contactPhone.phone, phones))) if (!byPhone.has(c.other)) byPhone.set(c.other, c);
    const mails = rule === "email" || rule === "both" ? part.map((g) => g.email).filter((x): x is string => !!x) : [];
    if (mails.length) for (const c of await tx.select(cols).from(s.contact).where(and(inArray(sql`lower(${s.contact.email})`, mails), eq(s.contact.isGroup, false)))) byEmail.set(c.email!.toLowerCase(), c);
  }
  return (g: Row) => byPhone.get(g.phone) ?? (g.email ? byEmail.get(g.email) : undefined);
}

/** A trial run: nothing is saved. What the person decides on: how many are new, who is there already, and every problem. */
export async function checkImport(actor: Actor, rows: string[][], map: (string | null)[]) {
  return withActor(actor, async (tx) => {
    const { good, skipped, notes } = await prepare(tx, actor, rows, map);
    const find = await known(tx, good);
    const there = good.map((g) => ({ g, c: find(g) })).filter((x) => x.c);
    return { fresh: good.length - there.length, existing: there.length, examples: there.slice(0, 5).map(({ g, c }) => ({ row: g.row, file: g.name, name: c!.name, phone: c!.phone })), skipped, notes };
  });
}

/** Adds the customers. `decision` says what happens to those already in the company. */
export async function runImport(actor: Actor, rows: string[][], map: (string | null)[], decision: Decision): Promise<ImportResult> {
  // Callers check the "contacts → import" permission; RLS still limits what an employee can touch.
  if (!DECISIONS.includes(decision)) throw new Error("choose what to do with existing customers");
  return withActor(actor, async (tx) => {
    const { good, skipped, notes } = await prepare(tx, actor, rows, map);
    const find = await known(tx, good);
    const res: ImportResult = { created: 0, updated: 0, skipped, notes };
    const tagged: { id: string; tags: string[] }[] = [];
    const filled = (o: unknown) => Object.fromEntries(Object.entries((o as Record<string, unknown>) ?? {}).filter(([, v]) => v !== null && v !== "" && !(Array.isArray(v) && !v.length)));
    const fresh: (Row & { id: string })[] = [];
    for (const g of good) {
      const cur = find(g);
      if (!cur) {
        fresh.push({ ...g, id: randomUUID() });
        continue;
      }
      if (decision === "skip") {
        res.skipped.push({ row: g.row, reason: "already exists" });
        continue;
      }
      const over = decision === "overwrite";
      await tx
        .update(s.contact)
        .set({
          name: (over ? g.name || cur.name : cur.name || g.name) ?? null,
          email: (over ? g.email || cur.email : cur.email || g.email) ?? null,
          custom: over ? { ...(cur.custom as object), ...g.custom } : { ...(cur.custom as object), ...g.custom, ...filled(cur.custom) },
          updatedAt: new Date(),
          // A file never takes a customer from whoever is responsible for them.
          ...(cur.ownerUserId || !g.owner ? {} : { ownerUserId: g.owner }),
        })
        .where(eq(s.contact.id, cur.id));
      res.updated++;
      tagged.push({ id: cur.id, tags: g.tags });
    }
    for (let i = 0; i < fresh.length; i += 500) {
      const part = fresh.slice(i, i + 500);
      // Read back in a second step, as in createContact: an insert that returns the row is refused for an employee.
      await tx.insert(s.contact).values(part.map((g) => ({ id: g.id, phone: g.phone, name: g.name, email: g.email, custom: g.custom, ownerUserId: g.owner, source: "import" }))).onConflictDoNothing();
      const made = new Set((await tx.select({ id: s.contact.id }).from(s.contact).where(inArray(s.contact.id, part.map((g) => g.id)))).map((r) => r.id));
      for (const g of part) {
        // Someone else's customer already has this number.
        if (!made.has(g.id)) res.skipped.push({ row: g.row, reason: "already exists" });
        else {
          res.created++;
          tagged.push({ id: g.id, tags: g.tags });
        }
      }
    }
    const names = [...new Set(tagged.flatMap((t) => t.tags))];
    if (names.length) {
      await tx.insert(s.tag).values(names.map((name) => ({ name }))).onConflictDoNothing();
      const ids = new Map((await tx.select({ id: s.tag.id, name: s.tag.name }).from(s.tag).where(inArray(s.tag.name, names))).map((t) => [t.name, t.id]));
      const links = tagged.flatMap((t) => [...new Set(t.tags)].map((n) => ({ contactId: t.id, tagId: ids.get(n)! }))).filter((l) => l.tagId);
      for (let i = 0; i < links.length; i += 1000) await tx.insert(s.contactTag).values(links.slice(i, i + 1000)).onConflictDoNothing();
    }
    res.skipped.sort((a, b) => a.row - b.row);
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "contact", entityId: "import", action: "contacts.imported", data: { created: res.created, updated: res.updated, skipped: res.skipped.length, decision } });
    return res;
  });
}

/** A CSV made from the template, existing customers completed where empty (the old one-step way; tests use it). */
export async function importContactsCsv(actor: Actor, text: string) {
  const rows = parseCsv(text);
  const { columns } = await readImport(actor, rows);
  return runImport(actor, rows, columns.map((c) => c.target), "fill");
}
