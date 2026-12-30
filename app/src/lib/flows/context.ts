/** What a run knows right now: customer, card, document, payment, earlier results. Read fresh before every step. */
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Tx } from "@/db/client";
import * as s from "@/db/schema";
import { loadCtx, type Ctx } from "@/lib/automation/engine";
import { fromMinor, toMinor } from "@/lib/finance/money";
import { render } from "@/lib/templates/render";
import { renderCtx } from "@/lib/automation/engine";
import { addDays, dayDiff, localDay } from "./time";
import type { FlowCond, FlowRefs } from "./types";

export type FlowCtx = {
  base: Ctx;
  companyId: string;
  refs: FlowRefs;
  outputs: Record<string, Record<string, unknown>>;
  doc: typeof s.finDoc.$inferSelect | null;
  payment: typeof s.finPayment.$inferSelect | null;
  tz: string;
  now: Date;
  baseUrl: string;
};

export async function loadFlowCtx(tx: Tx, companyId: string, refs: FlowRefs, outputs: FlowCtx["outputs"], o: { depth: number; now: Date; baseUrl: string }): Promise<FlowCtx> {
  const ev = refs.event ?? {};
  const base = await loadCtx(tx, companyId, { ...ev, contactId: refs.contactId, workItemId: refs.workItemId, conversationId: refs.conversationId, depth: o.depth });
  const [doc] = refs.docId ? await tx.select().from(s.finDoc).where(eq(s.finDoc.id, refs.docId)) : [];
  const [payment] = refs.paymentId
    ? await tx.select().from(s.finPayment).where(eq(s.finPayment.id, refs.paymentId))
    : [];
  const ctx: FlowCtx = { base, companyId, refs, outputs, doc: doc ?? null, payment: payment ?? null, tz: base.settings.region.timeZone, now: o.now, baseUrl: o.baseUrl };
  base.extra = (key) => {
    const v = valueOf(ctx, key);
    return v === undefined ? undefined : Array.isArray(v) ? v.join("، ") : v === null ? "" : String(v);
  };
  return ctx;
}

/** The latest payment that still counts on a document. */
export async function lastPayment(tx: Tx, docId: string) {
  const [p] = await tx.select().from(s.finPayment).where(and(eq(s.finPayment.docId, docId), isNull(s.finPayment.voidedAt))).orderBy(desc(s.finPayment.createdAt)).limit(1);
  return p ?? null;
}

/** A variable's value; undefined when flows don't define it (older variables fall to the template renderer). */
export function valueOf(c: FlowCtx, key: string): unknown {
  const { contact, item, payload } = c.base;
  if (key.startsWith("steps.")) {
    const [, id, out] = key.split(".");
    return c.outputs[id]?.[out] ?? null;
  }
  if (key.startsWith("contact.field.")) return (contact?.custom as Record<string, unknown> | undefined)?.[key.slice(14)] ?? null;
  if (key.startsWith("card.field.")) return (item?.data as Record<string, unknown> | undefined)?.[key.slice(11)] ?? null;
  const cur = c.doc?.currency ?? "AED";
  const amount = (v: string | null | undefined) => (v == null ? null : fromMinor(toMinor(v, cur), cur));
  const url = (p: string, token?: string) => (token ? `${c.baseUrl.replace(/\/$/, "")}/${p}/${token}` : null);
  switch (key) {
    case "contact.email": return contact?.email ?? null;
    case "contact.source": return contact?.source ?? null;
    case "contact.owner": return contact?.ownerUserId ?? null;
    case "contact.dnd": return contact ? String(contact.dnd) : null;
    case "card.ref": return item?.ref ?? null;
    case "card.title": return item?.title ?? null;
    case "card.type": return item?.typeKey ?? null;
    case "card.stage": return item?.stage ?? null;
    case "card.status": return item?.status ?? null;
    case "card.assignee": return item?.assigneeUserId ?? null;
    case "card.source": return item?.source ?? null;
    case "card.created_by": return item?.createdByName ?? null;
    case "message.text": return payload.text ?? null;
    case "message.first": return payload.firstMessage ? "true" : "false";
    case "doc.number": return c.doc?.number ?? null;
    case "doc.status": return c.doc?.status ?? null;
    case "doc.total": return amount(c.doc?.total);
    case "doc.paid": return amount(c.doc?.paidTotal);
    case "doc.balance": return c.doc ? fromMinor(toMinor(c.doc.total, cur) - toMinor(c.doc.paidTotal, cur), cur) : null;
    case "doc.currency": return c.doc?.currency ?? null;
    case "doc.issue_date": return c.doc?.issueDate ?? null;
    case "doc.due_date": return c.doc?.dueDate ?? null;
    case "doc.valid_until": return c.doc?.validUntil ?? null;
    case "doc.link": return url("d", c.doc?.publicToken);
    case "payment.amount": return amount(c.payment?.amount);
    case "payment.number": return c.payment?.number ?? null;
    case "payment.link": return url("r", c.payment?.publicToken);
    case "today": return localDay(c.tz, c.now);
  }
  return undefined;
}

/** Fills {{variables}} of any kind in a setting the program reads (a date stays yyyy-mm-dd). */
export const fill = (c: FlowCtx, text: unknown) => render(String(text ?? ""), { ...renderCtx(c.base, c.baseUrl), dateFormat: undefined }).trim();
/** The same in words a person reads: dates the company's way. */
export const words = (c: FlowCtx, text: unknown) => render(String(text ?? ""), renderCtx(c.base, c.baseUrl)).trim();

export function holds(c: FlowCtx, cond: FlowCond): boolean {
  const want = (cond.value ?? "").trim();
  if (cond.op === "has_tag" || cond.op === "no_tag") {
    const has = !!c.base.contact?.tags.some((t) => t.toLowerCase() === want.toLowerCase());
    return cond.op === "has_tag" ? has : !has;
  }
  let v = valueOf(c, cond.field);
  if (v === undefined) v = render(`{{${cond.field}}}`, renderCtx(c.base, c.baseUrl)); // contact.name, company.*…
  const list = (Array.isArray(v) ? v : [v]).filter((x) => x !== null && x !== undefined && x !== "").map((x) => String(x).toLowerCase());
  const w = fill(c, want).toLowerCase();
  if (cond.op === "set") return list.length > 0;
  if (cond.op === "unset") return list.length === 0;
  if (!list.length) return cond.op === "neq" || cond.op === "not_contains";
  const num = (x: string) => (x.trim() === "" ? NaN : Number(x.replace(/,/g, "")));
  const same = (x: string) => x === w || (Number.isFinite(num(x)) && Number.isFinite(num(w)) && num(x) === num(w));
  const day = list[0].slice(0, 10);
  const today = localDay(c.tz, c.now);
  switch (cond.op) {
    case "eq": return list.some(same);
    case "neq": return !list.some(same);
    case "contains": return list.some((x) => x.includes(w));
    case "not_contains": return !list.some((x) => x.includes(w));
    case "starts": return list.some((x) => x.startsWith(w));
    case "ends": return list.some((x) => x.endsWith(w));
    case "in": return w.split(/[,،]/).map((x) => x.trim()).some((x) => list.includes(x));
    case "gt": return num(list[0]) > num(w);
    case "gte": return num(list[0]) >= num(w);
    case "lt": return num(list[0]) < num(w);
    case "lte": return num(list[0]) <= num(w);
    case "before": return day < w;
    case "after": return day > w;
    case "last_days": return dayDiff(day, today) >= 0 && day >= addDays(today, -Math.trunc(num(w) || 0));
    case "next_days": return dayDiff(today, day) >= 0 && day <= addDays(today, Math.trunc(num(w) || 0));
  }
  return false;
}

export const passes = (c: FlowCtx, match: "all" | "any", conds: FlowCond[]) => !conds.length || (match === "any" ? conds.some((x) => holds(c, x)) : conds.every((x) => holds(c, x)));
