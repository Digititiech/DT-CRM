import { isoDay, writeDay, type DateFormat } from "@/lib/dates";
import type { FieldDef } from "./defaults";

/**
 * Card titles built from a workflow's title template, as GoHighLevel did, e.g.
 * "{phone} | {field.priority} | {created}" → "0501551570 | Medium | 24-12-2026@15:33".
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
  dateFormat?: DateFormat;
  /** Form answers for {answer.<question key>} (form title templates). */
  answers?: Record<string, unknown>;
  answerFields?: { key: string; options?: { value: string; labelAr: string; labelEn: string }[] }[];
};

/** UAE numbers in local form (971501551570 → 0501551570); others with +. */
export function localPhone(phone: string) {
  return phone.startsWith("971") && phone.length === 12 ? `0${phone.slice(3)}` : `+${phone}`;
}

function when(d: Date, tz: string, withTime: boolean, f?: DateFormat) {
  const day = writeDay(isoDay(d, tz), f);
  return withTime ? `${day}@${new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d)}` : day;
}

function fieldText(f: FieldDef | undefined, v: unknown, df?: DateFormat): string {
  if (v == null || v === "") return "";
  if (f?.type === "date") return writeDay(String(v).slice(0, 10), df) || String(v);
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
        case "created": return when(i.createdAt, tz, true, i.dateFormat);
        case "date": return when(i.createdAt, tz, false, i.dateFormat);
        case "field": return sub ? fieldText(i.fields.find((f) => f.key === sub), i.data[sub], i.dateFormat) : "";
        case "contact": return sub ? String(i.contact.custom?.[sub] ?? "") : "";
        case "answer": return sub ? fieldText(i.answerFields?.find((f) => f.key === sub) as FieldDef | undefined, i.answers?.[sub], i.dateFormat) : "";
        default: return "";
      }
    }).trim();
  const parts = i.template.split("|").map(one).filter(Boolean);
  return parts.join(" | ").slice(0, 200);
}
