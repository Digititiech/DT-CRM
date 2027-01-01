import { companyDial } from "@/lib/settings/company";
import { contactByPhone } from "@/lib/contacts/lookup";
import { and, asc, eq, sql } from "drizzle-orm";
import { isLive } from "@/lib/platform/lifecycle";
import { getDb, withActor, withSystem, type Actor, type Db, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import type { FormFieldDef } from "@/db/schema";
import { saveFile } from "@/lib/files/store";
import { alertNewCustomer } from "@/lib/settings/company";
import { emit } from "@/lib/automation/emit";
import { readContactToken } from "@/lib/templates/render";
import { DEFAULT_ASSIGNEE_KEY } from "@/lib/settings/keys";
import { toInternational } from "./phone";

export { DUPLICATE_RULE_KEY } from "@/lib/settings/keys";
import { DUPLICATE_RULE_KEY } from "@/lib/settings/keys";
import { applyTitleTemplate } from "@/lib/work/title-apply";
export const DUPLICATE_RULES = ["phone", "email", "both", "allow"] as const;
export type DuplicateRule = (typeof DUPLICATE_RULES)[number];
const MAX_FILE = 16 * 1024 * 1024;

export const slugify = (x: string) => x.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

export async function listForms(actor: Actor) {
  return withActor(actor, async (tx) => {
    const forms = await tx.select().from(s.form).orderBy(asc(s.form.name));
    const counts = await tx
      .select({ formId: s.formSubmission.formId, n: sql<number>`count(*)::int`, last: sql<Date | null>`max(${s.formSubmission.createdAt})` })
      .from(s.formSubmission)
      .groupBy(s.formSubmission.formId);
    const by = new Map(counts.map((c) => [c.formId, c]));
    return forms.map((f) => ({ ...f, submissions: by.get(f.id)?.n ?? 0, lastSubmission: by.get(f.id)?.last ?? null }));
  });
}

export async function getForm(actor: Actor, id: string) {
  return withActor(actor, async (tx) => (await tx.select().from(s.form).where(eq(s.form.id, id)))[0] ?? null);
}

function cleanFields(fields: FormFieldDef[]) {
  const keys = new Set<string>();
  return fields.map((f, i) => {
    const key = slugify(f.key || f.labelEn || `field-${i + 1}`).replace(/-/g, "_") || `field_${i + 1}`;
    if (keys.has(key)) throw new Error(`duplicate field key ${key}`);
    keys.add(key);
    if (!f.labelAr?.trim() && !f.labelEn?.trim()) throw new Error("every field needs a label");
    return { ...f, key, labelAr: f.labelAr?.trim() ?? "", labelEn: f.labelEn?.trim() ?? "", mapsTo: f.mapsTo || "none" };
  });
}

export type FormValues = { name: string; slug?: string; titleAr: string; titleEn: string; introAr?: string; introEn?: string; fields: FormFieldDef[]; createTypeKey?: string | null; cardTitleTemplate?: string | null; tag?: string | null; duplicateRule?: string | null; thanksAr?: string; thanksEn?: string; active?: boolean };
export const saveForm = (actor: Actor, id: string | null, v: FormValues) => withActor(actor, (tx) => saveFormIn(tx, id, v));

/** The same inside a transaction that is already open. */
export async function saveFormIn(tx: Tx, id: string | null, v: FormValues) {
  const name = v.name.trim();
  if (!name) throw new Error("name required");
  const fields = cleanFields(v.fields);
  if (!fields.some((f) => f.mapsTo === "contact.phone")) throw new Error("a form needs a phone field mapped to the customer's phone");
  const row = {
    name,
    slug: slugify(v.slug || v.name) || `form-${Date.now()}`,
    titleAr: v.titleAr,
    titleEn: v.titleEn,
    introAr: v.introAr ?? "",
    introEn: v.introEn ?? "",
    fields,
    createTypeKey: v.createTypeKey || null,
    cardTitleTemplate: v.cardTitleTemplate?.trim().slice(0, 200) || null,
    tag: v.tag?.trim() || null,
    duplicateRule: DUPLICATE_RULES.includes(v.duplicateRule as DuplicateRule) ? v.duplicateRule : null,
    thanksAr: v.thanksAr || "شكراً لك، وصلنا طلبك وسنتواصل معك قريباً.",
    thanksEn: v.thanksEn || "Thank you, we received your request and will contact you soon.",
    active: v.active ?? true,
    updatedAt: new Date(),
  };
  if (id) {
    const r = await tx.update(s.form).set(row).where(eq(s.form.id, id)).returning({ id: s.form.id });
    if (!r.length) throw new Error("not allowed");
    return id;
  }
  const [r] = await tx.insert(s.form).values(row).returning({ id: s.form.id });
  return r.id;
}

/** Public page: the company (by its short link) and an active form. No sign-in. */
export async function publicForm(companySlug: string, formSlug: string, db: Db = getDb()) {
  const [c] = await db.select({ id: s.company.id, name: s.company.name, slug: s.company.slug, status: s.company.status }).from(s.company).where(eq(s.company.slug, companySlug));
  if (!c || !isLive(c.status)) return null; // paid or on trial
  const r = await withSystem(c.id, async (tx) => ({ form: (await tx.select().from(s.form).where(and(eq(s.form.slug, formSlug), eq(s.form.active, true))))[0] ?? null, dial: await companyDial(tx) }), db);
  return r.form ? { company: c, form: r.form, dial: r.dial } : null;
}

async function setting<T>(tx: Tx, key: string): Promise<T | null> {
  const [r] = await tx.select({ value: s.setting.value }).from(s.setting).where(eq(s.setting.key, key));
  return (r?.value as T) ?? null;
}

export class FormError extends Error {
  constructor(public field: string | null, message: string) {
    super(message);
  }
}

/** How the form was opened: by a signed-in employee from inside the program, from its link, or on the company's website. */
export type FormVia = { kind: "staff"; userId: string; name: string } | { kind: "link" } | { kind: "embed" };

/**
 * Handles a public submission: validates, finds the customer by the company's
 * duplicate rule (or the personal link) or creates one, stores answers on the
 * customer / new request, tags, records the submission, and queues
 * "form.submitted" for the automations.
 */
export async function submitForm(companySlug: string, formSlug: string, data: FormData, db: Db = getDb(), via: FormVia = { kind: "link" }) {
  const found = await publicForm(companySlug, formSlug, db);
  if (!found) throw new FormError(null, "form not found");
  const { company, form } = found;
  if (String(data.get("website") ?? "")) throw new FormError(null, "rejected"); // honeypot
  const fields = form.fields as FormFieldDef[];
  const answers: Record<string, unknown> = {};
  const files: Record<string, { path: string; name: string; mime: string }[]> = {};
  for (const f of fields) {
    const name = `q_${f.key}`;
    if (f.type === "file") {
      const list = data.getAll(name).filter((x): x is File => x instanceof File && x.size > 0);
      if (f.required && !list.length) throw new FormError(f.key, "required");
      for (const file of list) {
        if (file.size > MAX_FILE) throw new FormError(f.key, "file too large");
        const path = await saveFile(Buffer.from(await file.arrayBuffer()), file.type || "application/octet-stream", file.name);
        (files[f.key] ??= []).push({ path, name: file.name, mime: file.type || "application/octet-stream" });
      }
      continue;
    }
    if (f.type === "multiselect") {
      const picked = [...new Set(data.getAll(name).map((x) => String(x).trim()).filter(Boolean))];
      if (f.required && !picked.length) throw new FormError(f.key, "required");
      if (picked.some((x) => !f.options?.some((o) => o.value === x))) throw new FormError(f.key, "invalid choice");
      if (picked.length) answers[f.key] = picked;
      continue;
    }
    const raw = String(data.get(name) ?? "").trim();
    if (f.required && !raw) throw new FormError(f.key, "required");
    if (!raw) continue;
    if (raw.length > 4000) throw new FormError(f.key, "too long");
    if (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) throw new FormError(f.key, "invalid email");
    if (f.type === "select" && f.options?.length && !f.options.some((o) => o.value === raw)) throw new FormError(f.key, "invalid choice");
    if (f.type === "rating" && !/^[1-5]$/.test(raw)) throw new FormError(f.key, "invalid rating");
    answers[f.key] = f.type === "number" || f.type === "rating" ? Number(raw) : raw;
  }
  const phoneField = fields.find((f) => f.mapsTo === "contact.phone");
  const phone = phoneField ? toInternational(String(answers[phoneField.key] ?? ""), found.dial) : null;
  if (!phone) throw new FormError(phoneField?.key ?? null, "invalid phone");
  const email = fields.filter((f) => f.mapsTo === "contact.email").map((f) => String(answers[f.key] ?? "")).find(Boolean)?.toLowerCase() || null;
  const personal = readContactToken(String(data.get("c") ?? ""));

  return withSystem(
    company.id,
    async (tx) => {
      const rule = (form.duplicateRule as DuplicateRule | null) ?? (await setting<DuplicateRule>(tx, DUPLICATE_RULE_KEY)) ?? "phone";
      let contact: { id: string; ownerUserId: string | null; custom: unknown; name: string | null; email: string | null } | undefined;
      if (personal) [contact] = await tx.select().from(s.contact).where(eq(s.contact.id, personal));
      if (!contact && rule !== "allow") {
        const byPhone = rule === "phone" || rule === "both" ? (await contactByPhone(tx, phone))?.contact : undefined;
        const byEmail = email && (rule === "email" || rule === "both") ? (await tx.select().from(s.contact).where(sql`lower(${s.contact.email}) = ${email}`))[0] : undefined;
        contact = byPhone ?? byEmail;
      }
      if (!contact && rule === "allow") {
        // Phone stays unique per company, so "allow" only means: don't merge by email.
        contact = (await contactByPhone(tx, phone))?.contact;
      }
      const created = !contact;
      const contactPatch: Record<string, unknown> = {};
      const custom: Record<string, unknown> = { ...((contact?.custom as Record<string, unknown>) ?? {}) };
      const itemData: Record<string, unknown> = {};
      let title: string | null = null;
      for (const f of fields) {
        const v = f.type === "file" ? files[f.key] : answers[f.key];
        if (v === undefined) continue;
        if (f.mapsTo === "contact.name") contactPatch.name = contact?.name || v;
        else if (f.mapsTo === "contact.email") contactPatch.email = contact?.email || v;
        else if (f.mapsTo.startsWith("contact.custom.")) {
          const k = f.mapsTo.slice("contact.custom.".length);
          custom[k] = f.type === "file" ? [...((custom[k] as unknown[]) ?? []), ...(v as unknown[])] : v;
        } else if (f.mapsTo === "item.title") title = String(v);
        else if (f.mapsTo.startsWith("item.")) itemData[f.mapsTo.slice(5)] = v;
      }
      const consent = { source: form.name, at: new Date().toISOString() };
      if (created) {
        const owner = (await setting<string>(tx, DEFAULT_ASSIGNEE_KEY)) || null;
        [contact] = await tx
          .insert(s.contact)
          .values({ phone, name: (contactPatch.name as string) ?? null, email: (contactPatch.email as string) ?? null, custom, ownerUserId: owner, source: `form:${form.slug}`, consent, lastActivityAt: new Date() })
          .returning();
        await emit(tx, "contact.created", { contactId: contact!.id, source: "form" });
        await alertNewCustomer(tx, { id: contact!.id, name: contact!.name, phone }, form.name);
      } else {
        await tx
          .update(s.contact)
          .set({ ...contactPatch, custom, consent, lastActivityAt: new Date(), updatedAt: new Date() })
          .where(eq(s.contact.id, contact!.id));
      }
      const c = contact!;
      if (form.tag) {
        await tx.insert(s.tag).values({ name: form.tag }).onConflictDoNothing();
        const [tg] = await tx.select({ id: s.tag.id }).from(s.tag).where(eq(s.tag.name, form.tag));
        await tx.insert(s.contactTag).values({ contactId: c.id, tagId: tg.id }).onConflictDoNothing();
      }
      let workItemId: string | null = null;
      if (form.createTypeKey) {
        const [type] = await tx.select().from(s.workItemType).where(eq(s.workItemType.key, form.createTypeKey));
        if (type) {
          const stages = type.stages as { key: string }[];
          const [w] = await tx
            .insert(s.workItem)
            .values({ typeId: type.id, contactId: c.id, stage: stages[0]?.key ?? "new", title, data: itemData, assigneeUserId: c.ownerUserId, source: `form_${via.kind}`, ...(via.kind === "staff" ? { createdByUserId: via.userId, createdByName: via.name } : {}), lastActivityAt: new Date() })
            .returning({ id: s.workItem.id });
          workItemId = w.id;
          await applyTitleTemplate(tx, w.id, { template: form.cardTitleTemplate, answers, answerFields: fields });
          await emit(tx, "item.created", { workItemId, contactId: c.id, typeKey: type.key, source: "form" });
        }
      }
      const [sub] = await tx
        .insert(s.formSubmission)
        .values({ formId: form.id, contactId: c.id, workItemId, data: { ...answers, ...Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v.map((x) => x.name)])) } })
        .returning({ id: s.formSubmission.id });
      await tx.insert(s.auditLog).values({ actorUserId: via.kind === "staff" ? via.userId : null, entity: "contact", entityId: c.id, action: "form_submitted", data: { form: form.name, via: via.kind } });
      await emit(tx, "form.submitted", { formId: form.id, formSlug: form.slug, submissionId: sub.id, contactId: c.id, workItemId, answers, created });
      return { contactId: c.id, workItemId, created, thanks: { ar: form.thanksAr, en: form.thanksEn } };
    },
    db,
  );
}
