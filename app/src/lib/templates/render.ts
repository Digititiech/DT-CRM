import { writeDay, type DateFormat } from "@/lib/dates";
import { VARIABLE_KEYS } from "./variables";
import { createHmac, timingSafeEqual } from "node:crypto";

export type RenderContext = {
  contact?: { id?: string; name?: string | null; phone?: string | null; custom?: Record<string, unknown> | null };
  /** Customer field definitions, so {{field.x}} shows a choice's label rather than its stored value. */
  fields?: { key: string; labelAr: string; labelEn: string; type: string; options?: { value: string; labelAr: string; labelEn: string }[] }[];
  user?: { name?: string | null };
  request?: { ref?: number | string | null; type?: string | null; stage?: string | null };
  company?: { name?: string | null; slug?: string | null; legalName?: string | null; phone?: string | null; email?: string | null; website?: string | null; reviewLink?: string | null };
  baseUrl?: string;
  /** More variables (flows): the text for a key, or undefined when it isn't one of them. */
  extra?: (key: string) => string | undefined;
  /** For words a person reads: a variable that is a day is written this way. Left out, it stays yyyy-mm-dd for the program's own use. */
  dateFormat?: DateFormat;
};

/** The variables offered in the template editor (and accepted by render). */
export const VARIABLES = VARIABLE_KEYS;

function secret() {
  const s = process.env.BETTER_AUTH_SECRET;
  if (!s) throw new Error("BETTER_AUTH_SECRET is not set");
  return s;
}

/** A personal form link token: the customer id plus a short HMAC, so it can't be guessed or altered. */
export function contactToken(contactId: string) {
  const mac = createHmac("sha256", secret()).update(`form:${contactId}`).digest("base64url").slice(0, 16);
  return `${contactId}.${mac}`;
}

export function readContactToken(token: string | null | undefined) {
  if (!token) return null;
  const [id, mac] = token.split(".");
  if (!id || !mac) return null;
  const want = createHmac("sha256", secret()).update(`form:${id}`).digest("base64url").slice(0, 16);
  const a = Buffer.from(mac), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}

/**
 * Fills {{variables}}. Unknown variables are left as they are, so a typo is
 * visible instead of silently empty. {{form:slug}} becomes the customer's
 * personal link to that form. {{field.key}} is the customer's own field value.
 */
export function render(body: string, ctx: RenderContext) {
  const name = ctx.contact?.name?.trim() || "";
  const values: Record<string, string> = {
    "contact.name": name,
    "contact.first_name": name.split(/\s+/)[0] ?? "",
    "contact.phone": ctx.contact?.phone ? `+${ctx.contact.phone}` : "",
    "user.name": ctx.user?.name ?? "",
    "request.ref": ctx.request?.ref != null ? `#${ctx.request.ref}` : "",
    "request.type": ctx.request?.type ?? "",
    "request.stage": ctx.request?.stage ?? "",
    "company.name": ctx.company?.name ?? "",
    "company.legal_name": ctx.company?.legalName || ctx.company?.name || "",
    "company.phone": ctx.company?.phone ?? "",
    "company.email": ctx.company?.email ?? "",
    "company.website": ctx.company?.website ?? "",
    "company.review_link": ctx.company?.reviewLink ?? "",
  };
  const say = (v: string) => (ctx.dateFormat ? writeDay(v, ctx.dateFormat) || v : v);
  return body.replace(/\{\{\s*(field\.[\p{L}\p{N}_:\- ]+?|(?:steps|card\.field|contact\.field)\.[\p{L}\p{N}_:\-. ]+?|[a-z_.]+|form:[a-z0-9-]+)\s*\}\}/giu, (all, key: string) => {
    const more = ctx.extra?.(key);
    if (more !== undefined) return say(more);
    if (key.startsWith("field.")) return say(fieldValue(ctx, key.slice(6).trim()));
    if (key.startsWith("form:")) {
      if (!ctx.baseUrl || !ctx.company?.slug) return all;
      const slug = key.slice(5);
      const q = ctx.contact?.id ? `?c=${encodeURIComponent(contactToken(ctx.contact.id))}` : "";
      return `${ctx.baseUrl}/f/${ctx.company.slug}/${slug}${q}`;
    }
    return key in values ? values[key] : all;
  });
}

/** A customer field as text: choices by their label, lists joined, empty when unset. */
function fieldValue(ctx: RenderContext, key: string): string {
  const v = ctx.contact?.custom?.[key];
  if (v == null || v === "") return "";
  const def = ctx.fields?.find((f) => f.key === key);
  const label = (x: unknown) => {
    const o = def?.options?.find((op) => op.value === String(x));
    return o ? o.labelAr || o.labelEn : String(x);
  };
  if (Array.isArray(v)) return def?.type === "file" ? "" : v.map(label).join("، ");
  if (typeof v === "object") return "";
  return label(v);
}
