import { eq } from "drizzle-orm";
import * as s from "@/db/schema";
import type { Tx } from "@/db/client";
import type { FieldDef, StageDef } from "./defaults";

/**
 * Card titles built from a workflow's title template, as GoHighLevel did, e.g.
 * "{phone} | {field.priority} | {created}" → "0501551570 | Medium | 24/12/2026@15:33".
 * Parts between "|" that come out empty are dropped.
 */
export const TITLE_TOKENS = ["phone", "name", "email", "ref", "type", "stage", "created", "date"] as const;

export type TitleInput = {
  template: string;
  contact: { phone: string; name: string | null; email: string | null; custom: Record<string, unknown> };
  data: Record<string, unknown>;
  fields: FieldDef[];
  ref?: number | null;
  typeName: string;
  stageName: string;
  createdAt: Date;
  timeZone?: string;
  /** Form answers for {answer.<question key>} (form title templates). */
  answers?: Record<string, unknown>;
  answerFields?: { key: string; options?: { value: string; labelAr: string; labelEn: string }[] }[];
};

/** UAE numbers in local form (971501551570 → 0501551570); others with +. */
export function localPhone(phone: string) {
  return phone.startsWith("971") && phone.length === 12 ? `0${phone.slice(3)}` : `+${phone}`;
}

function when(d: Date, tz: string, withTime: boolean) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return withTime ? `${p.day}/${p.month}/${p.year}@${p.hour}:${p.minute}` : `${p.day}/${p.month}/${p.year}`;
}

function fieldText(f: FieldDef | undefined, v: unknown): string {
  if (v == null || v === "") return "";
  const label = (x: unknown) => f?.options?.find((o) => o.value === x)?.labelEn ?? f?.options?.find((o) => o.value === x)?.labelAr ?? String(x);
  return Array.isArray(v) ? v.map(label).join(", ") : label(v);
}

export function buildTitle(i: TitleInput): string {
  const tz = i.timeZone ?? "Asia/Dubai";
  const one = (part: string) =>
    part.replace(/\{([a-z_]+)(?:\.([A-Za-z0-9_:-]+))?\}/g, (_m, k: string, sub?: string) => {
      switch (k) {
        case "phone": return localPhone(i.contact.phone);
        case "name": return i.contact.name ?? "";
        case "email": return i.contact.email ?? "";
        case "ref": return i.ref ? `#${i.ref}` : "";
        case "type": return i.typeName;
        case "stage": return i.stageName;
        case "created": return when(i.createdAt, tz, true);
        case "date": return when(i.createdAt, tz, false);
        case "field": return sub ? fieldText(i.fields.find((f) => f.key === sub), i.data[sub]) : "";
        case "contact": return sub ? String(i.contact.custom?.[sub] ?? "") : "";
        case "answer": return sub ? fieldText(i.answerFields?.find((f) => f.key === sub) as FieldDef | undefined, i.answers?.[sub]) : "";
        default: return "";
      }
    }).trim();
  const parts = i.template.split("|").map(one).filter(Boolean);
  return parts.join(" | ").slice(0, 200);
}

/** After a card is created: fill its title from the template when it has none. */
export async function applyTitleTemplate(tx: Tx, itemId: string, opts: { force?: boolean; template?: string | null; answers?: Record<string, unknown>; answerFields?: TitleInput["answerFields"] } = {}) {
  const [row] = await tx
    .select({ item: s.workItem, type: s.workItemType, contact: s.contact })
    .from(s.workItem)
    .innerJoin(s.workItemType, eq(s.workItemType.id, s.workItem.typeId))
    .innerJoin(s.contact, eq(s.contact.id, s.workItem.contactId))
    .where(eq(s.workItem.id, itemId));
  if (!row) return null;
  const template = opts.template?.trim() || (row.type.rules as { titleTemplate?: string }).titleTemplate;
  if (!template || (row.item.title && !opts.force)) return null;
  const stage = (row.type.stages as StageDef[]).find((x) => x.key === row.item.stage);
  const title = buildTitle({
    template,
    contact: { phone: row.contact.phone, name: row.contact.name, email: row.contact.email, custom: (row.contact.custom ?? {}) as Record<string, unknown> },
    data: (row.item.data ?? {}) as Record<string, unknown>,
    fields: row.type.fields as FieldDef[],
    ref: row.item.ref,
    typeName: row.type.nameAr,
    stageName: stage?.nameAr ?? row.item.stage,
    createdAt: row.item.createdAt,
    answers: opts.answers,
    answerFields: opts.answerFields,
  });
  if (!title) return null;
  await tx.update(s.workItem).set({ title }).where(eq(s.workItem.id, itemId));
  return title;
}
