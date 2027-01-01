import { companyDial } from "@/lib/settings/company";
import { randomUUID } from "node:crypto";
import { contactByPhone } from "@/lib/contacts/lookup";
import { eq, inArray } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";
import { CONTACT_FIELDS_KEY, type FieldDef } from "@/lib/work/defaults";
import { toInternational } from "@/lib/forms/phone";

/** RFC-4180 CSV (quotes, commas and new lines inside quotes); a UTF-8 BOM is dropped. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') (cell += '"'), i++;
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === "," || ch === ";" || ch === "\t") (row.push(cell), (cell = ""));
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim())) rows.push(row);
      (row = []), (cell = "");
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

const HEAD: Record<string, string> = {
  name: "name", الاسم: "name", "اسم العميل": "name",
  phone: "phone", الهاتف: "phone", "رقم الهاتف": "phone", mobile: "phone", الجوال: "phone",
  email: "email", البريد: "email", "البريد الإلكتروني": "email",
  tags: "tags", الوسوم: "tags", وسوم: "tags",
  owner: "owner", "owner email": "owner", المسؤول: "owner", "بريد المسؤول": "owner",
};

export type ImportResult = { created: number; updated: number; skipped: { row: number; reason: string }[] };

/** The header row of the downloadable template: fixed columns + the company's customer fields. */
export async function importTemplateHeader(actor: Actor) {
  const fields = await withActor(actor, async (tx) => ((await tx.select().from(s.setting).where(eq(s.setting.key, CONTACT_FIELDS_KEY)))[0]?.value ?? []) as FieldDef[]);
  return ["الاسم", "رقم الهاتف", "البريد الإلكتروني", "الوسوم", "بريد المسؤول", ...fields.filter((f) => f.type !== "file").map((f) => f.labelAr)];
}

/**
 * Adds customers from a CSV made from the template. A phone that already
 * exists updates only empty values and adds tags; nothing is overwritten.
 */
export async function importContactsCsv(actor: Actor, text: string): Promise<ImportResult> {
  // Callers check the "contacts → import" permission; RLS still limits what an employee can touch.
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error("the file has no customers");
  if (rows.length > 20001) throw new Error("up to 20,000 customers per file");
  return withActor(actor, async (tx) => {
    const fields = ((await tx.select().from(s.setting).where(eq(s.setting.key, CONTACT_FIELDS_KEY)))[0]?.value ?? []) as FieldDef[];
    const dial = await companyDial(tx);
    const header = rows[0].map((h) => h.trim().toLowerCase());
    const col = header.map((h) => HEAD[h] ?? (fields.find((f) => f.labelAr.toLowerCase() === h || f.labelEn.toLowerCase() === h || f.key === h)?.key ? `custom:${fields.find((f) => f.labelAr.toLowerCase() === h || f.labelEn.toLowerCase() === h || f.key === h)!.key}` : null));
    if (!col.includes("phone")) throw new Error("the file needs a phone column");
    const emails = [...new Set(rows.slice(1).map((r) => r[col.indexOf("owner")]?.trim().toLowerCase()).filter(Boolean))] as string[];
    const owners = emails.length ? await tx.select({ id: s.user.id, email: s.user.email }).from(s.user).where(inArray(s.user.email, emails)) : [];
    const own = actor.kind === "user" && actor.role === "agent" ? actor.userId : null;
    const res: ImportResult = { created: 0, updated: 0, skipped: [] };
    for (const [i, r] of rows.slice(1).entries()) {
      const get = (k: string) => r[col.indexOf(k)]?.trim() ?? "";
      const phone = toInternational(get("phone"), dial);
      if (!phone) {
        res.skipped.push({ row: i + 2, reason: "invalid phone" });
        continue;
      }
      const custom: Record<string, unknown> = {};
      col.forEach((c, j) => {
        if (!c?.startsWith("custom:") || !r[j]?.trim()) return;
        const f = fields.find((x) => x.key === c.slice(7))!;
        const v = r[j].trim();
        if (f.type === "select") custom[f.key] = f.options?.find((o) => [o.value, o.labelAr, o.labelEn].map((x) => x.toLowerCase()).includes(v.toLowerCase()))?.value ?? v;
        else if (f.type === "number" || f.type === "money") custom[f.key] = Number(v.replace(/[^\d.-]/g, "")) || null;
        else custom[f.key] = v;
      });
      // An employee's own file: they are the responsible one, as when adding a customer by hand (only managers assign others).
      const owner = own ?? owners.find((o) => o.email === get("owner").toLowerCase())?.id ?? null;
      const cur = (await contactByPhone(tx, phone))?.contact;
      let id: string;
      if (cur) {
        const old = (cur.custom as Record<string, unknown>) ?? {};
        const merged = { ...custom, ...Object.fromEntries(Object.entries(old).filter(([, v]) => v !== null && v !== "")) };
        await tx.update(s.contact).set({ name: cur.name || get("name") || null, email: cur.email || get("email") || null, custom: merged, updatedAt: new Date(), ...(cur.ownerUserId || !owner ? {} : { ownerUserId: owner }) }).where(eq(s.contact.id, cur.id));
        id = cur.id;
        res.updated++;
      } else {
        // Read back in a second step, as in createContact: an insert that returns the row is refused for an employee.
        id = randomUUID();
        await tx.insert(s.contact).values({ id, phone, name: get("name") || null, email: get("email") || null, custom, ownerUserId: owner, source: "import" }).onConflictDoNothing();
        const [made] = await tx.select({ id: s.contact.id }).from(s.contact).where(eq(s.contact.id, id));
        if (!made) {
          // Someone else's customer already has this number.
          res.skipped.push({ row: i + 2, reason: "already exists" });
          continue;
        }
        res.created++;
      }
      for (const tag of get("tags").split(/[|،,]/).map((x) => x.trim()).filter(Boolean)) {
        await tx.insert(s.tag).values({ name: tag }).onConflictDoNothing();
        const [t] = await tx.select({ id: s.tag.id }).from(s.tag).where(eq(s.tag.name, tag));
        await tx.insert(s.contactTag).values({ contactId: id, tagId: t.id }).onConflictDoNothing();
      }
    }
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "contact", entityId: "import", action: "contacts.imported", data: { created: res.created, updated: res.updated, skipped: res.skipped.length } });
    return res;
  });
}
