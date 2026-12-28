import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import * as s from "@/db/schema";
import type { FormFieldDef } from "@/db/schema";
import { contactFieldDefs, saveContactFieldsIn } from "@/lib/contacts/fields-admin";
import { embedCode } from "@/lib/forms/embed";
import { DUPLICATE_RULES, saveFormIn, slugify } from "@/lib/forms/service";
import { contactToken } from "@/lib/templates/render";
import type { FieldDef } from "@/lib/work/defaults";
import { ApiError } from "./api";

/** Forms and customer fields through API v1. Everything a call does happens in its one transaction: all of it, or nothing. */

type Json = Record<string, unknown>;
type Option = { value: string; labelAr: string; labelEn: string };
const bad = (message: string, code = "invalid") => new ApiError(422, code, message);
const has = (b: Json, k: string) => b[k] !== undefined;
const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

/** A text the caller sent; anything that isn't text is refused, not dropped. */
function text(b: Json, k: string, max: number, at = ""): string | undefined {
  const v = b[k];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string") throw bad(`${at}${k} must be text`);
  if (v.trim().length > max) throw bad(`${at}${k} is too long (at most ${max} characters)`);
  return v.trim();
}
function flag(b: Json, k: string, at = ""): boolean | undefined {
  if (b[k] === undefined) return undefined;
  if (typeof b[k] !== "boolean") throw bad(`${at}${k} must be true or false`);
  return b[k];
}

/* ---------------------------------------------------------------- types */

/** Outside name → the name the program keeps. "textarea" and "checkbox" are what other systems call them. */
const TYPES = { text: "text", textarea: "longtext", number: "number", phone: "phone", email: "email", date: "date", select: "select", checkbox: "multiselect", file: "file" } as const;
const FORM_TYPES = { ...TYPES, rating: "rating" } as const;
const FIELD_TYPES = { ...TYPES, money: "money" } as const;
const outType = (t: string) => (t === "longtext" ? "textarea" : t === "multiselect" ? "checkbox" : t);
function typeOf<T extends Record<string, string>>(allowed: T, v: unknown, at: string): T[keyof T] {
  if (typeof v !== "string" || !Object.hasOwn(allowed, v)) throw bad(`${at}type must be one of: ${Object.keys(allowed).join(", ")}`);
  return allowed[v] as T[keyof T];
}
/** Which answers a field can hold; an answer may also be written into a plain text field. */
const FAMILY: Record<string, string> = { text: "text", longtext: "text", phone: "text", email: "text", number: "number", money: "number", rating: "number", date: "date", select: "select", multiselect: "checkbox", file: "file" };
const fits = (from: string, to: string) => FAMILY[from] === FAMILY[to] || (FAMILY[to] === "text" && !["file", "checkbox"].includes(FAMILY[from]));

function labels(b: Json, at: string, max = 200) {
  const both = text(b, "label", max, at);
  const ar = text(b, "label_ar", max, at) || both, en = text(b, "label_en", max, at) || both;
  return ar || en ? { labelAr: ar || en!, labelEn: en || ar! } : null;
}
/** "Dubai", or {value, label} / {value, label_ar, label_en}. Known options keep the value customers already have. */
function options(v: unknown, at: string, known: Option[] = []): Option[] {
  if (!Array.isArray(v) || !v.length || v.length > 200) throw bad(`${at}options must be a list of 1 to 200 choices`);
  const out = v.map((o, i): Option => {
    const here = `${at}options[${i}].`;
    if (typeof o === "string" && o.trim()) {
      const t = o.trim().slice(0, 200);
      return known.find((k) => [k.value, k.labelAr, k.labelEn].includes(t)) ?? { value: t, labelAr: t, labelEn: t };
    }
    if (!o || typeof o !== "object" || Array.isArray(o)) throw bad(`${at}options[${i}] must be text or {value, label}`);
    const value = text(o as Json, "value", 200, here), l = labels(o as Json, here);
    const same = known.find((k) => (value ? k.value === value : k.labelAr === l?.labelAr));
    if (!value && !l) throw bad(`${here}label is required`);
    return { value: value || same?.value || l!.labelEn, labelAr: l?.labelAr ?? same?.labelAr ?? value!, labelEn: l?.labelEn ?? same?.labelEn ?? value! };
  });
  const twice = out.find((o, i) => out.findIndex((x) => x.value === o.value) !== i);
  if (twice) throw bad(`${at}options has "${twice.value}" twice`);
  return out;
}
/** A checkbox with no choices is one box to tick. */
const TICK: Option[] = [{ value: "yes", labelAr: "نعم", labelEn: "Yes" }];

/* ---------------------------------------------------------------- customer fields */

const KEY = /^[a-z][a-z0-9_]{0,39}$/;
const RESERVED = ["name", "phone", "email"];
export const fieldOut = (f: FieldDef, i: number) => ({ key: f.key, label_ar: f.labelAr, label_en: f.labelEn, type: outType(f.type), options: f.options ?? [], order: i + 1, pinned: !!f.pinned });

/** Two calls adding fields at the same moment must not lose one another's. */
const lockFields = (tx: Tx) => tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(app.cid()::text || ':contact_fields'))`);

function newField(b: Json, at = ""): FieldDef {
  const key = text(b, "key", 40, at);
  if (!key || !KEY.test(key)) throw bad(`${at}key is required: English letters, digits and _, starting with a letter`);
  if (RESERVED.includes(key)) throw bad(`${at}key "${key}" is already part of every customer; choose another`);
  const l = labels(b, at);
  if (!l) throw bad(`${at}label is required`);
  const type = typeOf(FIELD_TYPES, b.type ?? "text", at);
  const list = type === "select" || type === "multiselect";
  if (!list && has(b, "options")) throw bad(`${at}options are only for select and checkbox`);
  return { key, ...l, type, ...(list ? { options: type === "multiselect" && !has(b, "options") ? TICK : options(b.options, at) } : {}), ...(flag(b, "pinned", at) ? { pinned: true } : {}) };
}
/** 1 is the first place; left out, the field goes last. */
function place(list: FieldDef[], f: FieldDef, order: unknown) {
  const rest = list.filter((x) => x.key !== f.key);
  if (order === undefined) return [...rest, f];
  if (!Number.isInteger(order) || (order as number) < 1) throw bad("order must be a whole number from 1");
  rest.splice((order as number) - 1, 0, f);
  return rest;
}

export async function createField(tx: Tx, b: Json) {
  await lockFields(tx);
  const defs = await contactFieldDefs(tx);
  const f = newField(b);
  if (defs.some((d) => d.key === f.key)) throw bad(`a field with key "${f.key}" exists already; change it with PATCH /fields/${f.key}`, "exists");
  const saved = await saveContactFieldsIn(tx, { kind: "system" }, place(defs, f, b.order), { newKeys: true });
  const i = saved.findIndex((x) => x.key === f.key);
  return fieldOut(saved[i], i);
}

export async function patchField(tx: Tx, key: string, b: Json) {
  await lockFields(tx);
  const defs = await contactFieldDefs(tx);
  const i = defs.findIndex((d) => d.key === key);
  if (i < 0) throw new ApiError(404, "not_found", `no customer field with key "${key}"`);
  const cur = defs[i];
  if (has(b, "key") && b.key !== key) throw bad("a field's key can't be changed: customers' values are stored under it");
  if (has(b, "type") && typeOf(FIELD_TYPES, b.type, "") !== cur.type) throw bad("a field's type can't be changed: make a new field instead");
  const l = labels(b, ""), list = cur.type === "select" || cur.type === "multiselect";
  if (has(b, "options") && !list) throw bad("options are only for select and checkbox");
  const pinned = flag(b, "pinned") ?? cur.pinned;
  const f: FieldDef = {
    ...cur,
    // "label" sets both languages; label_ar or label_en alone leaves the other as it is.
    ...(l ? { labelAr: has(b, "label") || has(b, "label_ar") ? l.labelAr : cur.labelAr, labelEn: has(b, "label") || has(b, "label_en") ? l.labelEn : cur.labelEn } : {}),
    ...(has(b, "options") ? { options: options(b.options, "", cur.options) } : {}),
    pinned,
  };
  const saved = await saveContactFieldsIn(tx, { kind: "system" }, has(b, "order") ? place(defs, f, b.order) : defs.map((d) => (d.key === key ? f : d)));
  const at = saved.findIndex((x) => x.key === key);
  return fieldOut(saved[at], at);
}

/* ---------------------------------------------------------------- forms */

type FormRow = typeof s.form.$inferSelect;
async function addresses(tx: Tx) {
  const [co] = await tx.select({ slug: s.company.slug }).from(s.company).where(eq(s.company.id, sql`app.cid()`));
  const base = (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
  return (slug: string) => `${base}/f/${co?.slug}/${slug}`;
}
const briefOut = (f: FormRow, url: string) => ({ id: f.id, name: f.name, slug: f.slug, active: f.active, url, creates_card_in: f.createTypeKey });
function formOut(f: FormRow, url: string) {
  return {
    ...briefOut(f, url),
    embed_url: `${url}?embed=1`,
    embed_code: embedCode(url, f.slug, f.titleAr || f.titleEn || f.name),
    workflow_key: f.createTypeKey,
    title_ar: f.titleAr, title_en: f.titleEn, intro_ar: f.introAr, intro_en: f.introEn,
    fields: (f.fields as FormFieldDef[]).map((q) => ({ key: q.key, label_ar: q.labelAr, label_en: q.labelEn, type: outType(q.type), required: !!q.required, options: q.options ?? [], maps_to: q.mapsTo })),
    tag: f.tag,
    card_title_template: f.cardTitleTemplate,
    thank_you_message_ar: f.thanksAr, thank_you_message_en: f.thanksEn,
    duplicate_rule: f.duplicateRule ?? "company",
    created_at: f.createdAt, updated_at: f.updatedAt,
  };
}

export async function listFormsApi(tx: Tx) {
  const url = await addresses(tx);
  return { items: (await tx.select().from(s.form).orderBy(asc(s.form.name))).map((f) => briefOut(f, url(f.slug))) };
}
async function formRow(tx: Tx, id: string) {
  const [f] = isUuid(id) ? await tx.select().from(s.form).where(eq(s.form.id, id)) : [];
  if (!f) throw new ApiError(404, "not_found", "form not found");
  return f;
}
export async function getFormApi(tx: Tx, id: string) {
  const f = await formRow(tx, id);
  return formOut(f, (await addresses(tx))(f.slug));
}

/** An unknown workflow is refused with the ones that exist. */
async function workflow(tx: Tx, key: string | null) {
  if (!key) return null;
  const all = await tx.select().from(s.workItemType);
  const t = all.find((x) => x.key === key);
  if (!t) throw bad(`no workflow with key "${key}"; use one of: ${all.map((x) => x.key).join(", ") || "(none yet)"}, or leave workflow_key out`, "unknown_workflow");
  return { key: t.key, fields: t.fields as FieldDef[] };
}

/**
 * Turns the caller's questions into the form's own. Where an answer goes: maps_to when sent; otherwise the
 * customer's name, phone or email, then the customer field or the workflow field with the same key. A key that
 * is none of these is refused by name, or made as a customer field when create_missing_fields is true.
 */
async function questions(tx: Tx, v: unknown, wf: { key: string; fields: FieldDef[] } | null, create: boolean): Promise<FormFieldDef[]> {
  if (!Array.isArray(v) || !v.length || v.length > 100) throw bad("fields must be a list of 1 to 100 questions");
  const list = v.map((x, i) => {
    if (!x || typeof x !== "object" || Array.isArray(x)) throw bad(`fields[${i}] must be an object`);
    return x as Json;
  });
  if (create) await lockFields(tx);
  let defs = await contactFieldDefs(tx);
  const seen = new Set<string>();
  const missing: string[] = [], made: FieldDef[] = [], used = new Set<string>();
  const phoneNamed = list.some((b) => b.maps_to === "contact.phone" || (b.maps_to === undefined && b.key === "phone"));
  const emailNamed = list.some((b) => b.maps_to === "contact.email" || (b.maps_to === undefined && b.key === "email"));
  const known = (k: string) => defs.some((d) => d.key === k) || !!wf?.fields.some((d) => d.key === k);

  const out = list.map((b, i): FormFieldDef => {
    const at = `fields[${i}].`;
    const key = text(b, "key", 40, at);
    if (!key || !/^[a-z0-9][a-z0-9_]*$/.test(key)) throw bad(`${at}key is required: English small letters, digits and _`);
    if (seen.has(key)) throw bad(`${at}key "${key}" is used twice`);
    seen.add(key);
    const asked = b.type === undefined ? null : typeOf(FORM_TYPES, b.type, at);

    let to = text(b, "maps_to", 80, at);
    if (to === undefined) {
      if (key === "phone" || (!phoneNamed && asked === "phone" && !known(key) && !used.has("contact.phone"))) to = "contact.phone";
      else if (key === "email" || (!emailNamed && asked === "email" && !known(key) && !used.has("contact.email"))) to = "contact.email";
      else if (["name", "full_name", "customer_name"].includes(key) && !known(key)) to = "contact.name";
      else if (defs.some((d) => d.key === key)) to = `contact.custom.${key}`;
      else if (wf?.fields.some((d) => d.key === key)) to = `item.${key}`;
      else to = `contact.custom.${key}`; // missing: settled below
    }
    let def: FieldDef | undefined;
    if (to.startsWith("contact.custom.")) {
      const k = to.slice("contact.custom.".length);
      def = defs.find((d) => d.key === k);
      if (!def && create) {
        def = asked === "rating" ? { ...newField({ ...b, key: k, type: "number" }, at) } : newField({ ...b, key: k, pinned: undefined }, at);
        defs = [...defs, def];
        made.push(def);
      }
      if (!def) missing.push(k);
    } else if (to.startsWith("item.")) {
      if (!wf) throw bad(`${at}maps_to "${to}" needs workflow_key`);
      const k = to.slice(5);
      if (k !== "title" && !(def = wf.fields.find((d) => d.key === k))) throw bad(`${at}maps_to: workflow "${wf.key}" has no field "${k}"; it has: ${wf.fields.map((d) => d.key).join(", ") || "none"}`, "unknown_field");
    } else if (!["none", "contact.name", "contact.phone", "contact.email"].includes(to)) throw bad(`${at}maps_to must be contact.name, contact.phone, contact.email, contact.custom.<key>, item.<key>, item.title or none`);
    if (to !== "none" && used.has(to)) throw bad(`${at}maps_to: two questions write to ${to}`);
    used.add(to);

    const fixed = to === "contact.phone" ? "phone" : to === "contact.email" ? "email" : null;
    const type = fixed ?? asked ?? (def ? (def.type === "money" ? "number" : def.type) : "text");
    if (asked && fixed && asked !== fixed) throw bad(`${at}type must be ${fixed} for ${to}`);
    if (def && !fits(type, def.type)) throw bad(`${at}type "${outType(type)}" can't be saved in "${def.key}", which is ${outType(def.type)}`);
    if (!def && !fixed && to !== "none" && ["file", "multiselect"].includes(type) && !to.startsWith("contact.custom.")) throw bad(`${at}type "${outType(type)}" can't be saved in ${to}`);
    const pick = type === "select" || type === "multiselect";
    if (!pick && has(b, "options")) throw bad(`${at}options are only for select and checkbox`);
    const opts = !pick ? undefined : has(b, "options") ? options(b.options, at, def?.options) : (def?.options ?? (type === "multiselect" ? TICK : options(undefined, at)));
    const strange = def?.options && opts?.find((o) => !def.options!.some((d) => d.value === o.value));
    if (strange) throw bad(`${at}options: "${strange.labelAr}" is not a choice of "${def!.key}"; it has: ${def!.options!.map((o) => o.labelAr).join(", ")}`);
    const l = labels(b, at) ?? (def && { labelAr: def.labelAr, labelEn: def.labelEn });
    if (!l) throw bad(`${at}label is required`);
    return { key, ...l, type: type as FormFieldDef["type"], ...(flag(b, "required", at) ? { required: true } : {}), ...(opts ? { options: opts } : {}), mapsTo: to };
  });
  if (missing.length)
    throw bad(`no customer${wf ? " or workflow" : ""} field with key: ${missing.join(", ")}. Create it with POST /fields, send create_missing_fields: true, or send maps_to: "none" to keep the answer with the submission only`, "unknown_field");
  if (!used.has("contact.phone")) throw bad('a form needs a phone question, so the program knows who sent it: add {"key":"phone","type":"phone","label":"…","required":true}', "phone_required");
  if (made.length) await saveContactFieldsIn(tx, { kind: "system" }, defs, { newKeys: true });
  return out;
}

/** "title" sets both languages; title_ar / title_en set one. */
function pair(b: Json, k: string, max: number, cur: [string, string]): [string, string] {
  const both = text(b, k, max);
  return [text(b, `${k}_ar`, max) ?? both ?? cur[0], text(b, `${k}_en`, max) ?? both ?? cur[1]];
}

async function write(tx: Tx, cur: FormRow | null, b: Json) {
  const name = has(b, "name") || !cur ? text(b, "name", 120) : cur.name;
  if (!name) throw bad("name is required");
  const wf = await workflow(tx, has(b, "workflow_key") ? text(b, "workflow_key", 60) || null : (cur?.createTypeKey ?? null));
  if (!cur && !has(b, "fields")) throw bad("fields is required: the form's questions");
  const create = flag(b, "create_missing_fields") ?? false;
  const fields = has(b, "fields") ? await questions(tx, b.fields, wf, create) : (cur!.fields as FormFieldDef[]);
  const lost = fields.find((f) => f.mapsTo.startsWith("item.") && f.mapsTo !== "item.title" && !wf?.fields.some((d) => `item.${d.key}` === f.mapsTo));
  if (lost && has(b, "workflow_key")) throw bad(`question "${lost.key}" writes to ${lost.mapsTo}, which ${wf ? `workflow "${wf.key}" doesn't have` : "needs a workflow"}; send fields too`, "unknown_field");

  const [titleAr, titleEn] = pair(b, "title", 200, cur ? [cur.titleAr, cur.titleEn] : [name, name]);
  const [introAr, introEn] = pair(b, "intro", 2000, [cur?.introAr ?? "", cur?.introEn ?? ""]);
  const [thanksAr, thanksEn] = pair(b, "thank_you_message", 1000, [cur?.thanksAr ?? "", cur?.thanksEn ?? ""]);
  let rule = cur?.duplicateRule ?? null;
  if (has(b, "duplicate_rule")) {
    const r = b.duplicate_rule;
    if (r !== "company" && r !== null && !DUPLICATE_RULES.includes(r as never)) throw bad(`duplicate_rule must be one of: company, ${DUPLICATE_RULES.join(", ")}`);
    rule = r === "company" ? null : (r as string | null);
  }

  // The address stays when the name changes: it is already in customers' hands.
  const sent = text(b, "slug", 40);
  if (sent !== undefined && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(sent)) throw bad("slug: English small letters, digits and - only");
  let slug = sent || cur?.slug || slugify(name) || "form";
  const taken = async (x: string) => (await tx.select({ id: s.form.id }).from(s.form).where(and(eq(s.form.slug, x), cur ? ne(s.form.id, cur.id) : undefined))).length > 0;
  if (await taken(slug)) {
    if (sent) throw bad(`slug "${sent}" belongs to another form`, "exists");
    const base = slug.slice(0, 32);
    for (let n = 2; await taken(slug); n++) slug = `${base}-${n}`;
  }
  const id = await saveFormIn(tx, cur?.id ?? null, {
    name, slug, titleAr, titleEn, introAr, introEn, fields, createTypeKey: wf?.key ?? null, thanksAr, thanksEn, duplicateRule: rule,
    cardTitleTemplate: has(b, "card_title_template") ? text(b, "card_title_template", 200) : cur?.cardTitleTemplate,
    tag: has(b, "tag") ? text(b, "tag", 40) : cur?.tag,
    active: flag(b, "active") ?? cur?.active ?? true,
  });
  await tx.insert(s.auditLog).values({ entity: "form", entityId: id, action: cur ? "form.updated" : "form.created", data: { name, via: "api" } });
  return getFormApi(tx, id);
}
/** One writer per company at a time, so two new forms never race for one address. */
const lockForms = (tx: Tx) => tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(app.cid()::text || ':forms'))`);
export async function createForm(tx: Tx, b: Json) {
  await lockForms(tx);
  return write(tx, null, b);
}
export async function patchForm(tx: Tx, id: string, b: Json) {
  await lockForms(tx);
  return write(tx, await formRow(tx, id), b);
}

/** The signed link that already knows who the customer is. */
export async function personalLink(tx: Tx, id: string, b: Json) {
  const f = await formRow(tx, id);
  const { findContact } = await import("./api");
  const c = await findContact(tx, b);
  if (c.isGroup) throw bad("a group has no personal link");
  return { contact_id: c.id, url: `${(await addresses(tx))(f.slug)}?c=${encodeURIComponent(contactToken(c.id))}` };
}

export async function listSubmissions(tx: Tx, id: string, u: URL) {
  const f = await formRow(tx, id);
  const limit = Math.min(100, Math.max(1, Number(u.searchParams.get("limit")) || 25)), offset = Math.max(0, Number(u.searchParams.get("offset")) || 0);
  const since = u.searchParams.get("since");
  const from = since ? new Date(since) : null;
  if (from && Number.isNaN(from.getTime())) throw bad("since must be a date, such as 2026-12-31 or 2026-12-31T08:00:00Z");
  const rows = await tx
    .select({ x: s.formSubmission, ref: s.workItem.ref })
    .from(s.formSubmission)
    .leftJoin(s.workItem, eq(s.workItem.id, s.formSubmission.workItemId))
    .where(and(eq(s.formSubmission.formId, f.id), from ? sql`${s.formSubmission.createdAt} >= ${from}` : undefined))
    .orderBy(desc(s.formSubmission.createdAt), desc(s.formSubmission.id))
    .limit(limit)
    .offset(offset);
  return { items: rows.map(({ x, ref }) => ({ id: x.id, contact_id: x.contactId, card_ref: ref, answers: x.data, created_at: x.createdAt })), limit, offset };
}
