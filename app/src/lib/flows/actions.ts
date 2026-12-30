/** What each action does. Every entry of the registry has its executor here (checked by tests). */
import { and, count, eq, gte, inArray } from "drizzle-orm";
import type { Tx } from "@/db/client";
import * as s from "@/db/schema";
import type { RuleAction } from "@/db/schema";
import { runActions } from "@/lib/automation/engine";
import * as fin from "@/lib/finance/service";
import { getFinanceSettings } from "@/lib/finance/settings";
import { fill, words, lastPayment, passes, type FlowCtx } from "./context";
import type { ActionType } from "./registry";
import { addDays, isRealDay, localDay, zoned } from "./time";
import type { DocLineInput, FlowRefs, FlowStep } from "./types";

export type StepResult = {
  status: "done" | "skipped";
  note?: string;
  /** For the run log, and (outputs) for {{steps.id.key}}. */
  data?: Record<string, unknown>;
  outputs?: Record<string, unknown>;
  refs?: Partial<FlowRefs>;
  waitUntil?: Date;
  branch?: "then" | "else";
  stop?: true;
};
export type Exec = { tx: Tx; ctx: FlowCtx; step: FlowStep; dailyCap: number; random: () => number };

/** Something a retry can't fix: the person must change the flow or the data. */
export class StepError extends Error {}

const done = (r: Omit<StepResult, "status"> = {}): StepResult => ({ status: "done", ...r });
const skip = (note: string, data?: Record<string, unknown>): StepResult => ({ status: "skipped", note, data });
const sys = (x: Exec) => ({ kind: "system" as const, companyId: x.ctx.companyId });
const val = (x: Exec, k: string) => fill(x.ctx, x.step.with[k]);
const say = (x: Exec, k: string) => words(x.ctx, x.step.with[k]);
const num = (x: Exec, k: string) => {
  const t = val(x, k).replace(/,/g, "");
  if (!t) return undefined;
  const n = Number(t);
  if (!Number.isFinite(n)) throw new StepError(`not a number: ${t}`);
  return n;
};

/** Before any automated message: is there a customer, may we write, and not too often today. */
async function mayWrite(x: Exec): Promise<StepResult | null> {
  const c = x.ctx.base.contact;
  if (!c) return skip("no_contact");
  if (c.dnd) return skip("dnd");
  const day = zoned(localDay(x.ctx.tz, x.ctx.now), "00:00", x.ctx.tz);
  const [{ n }] = await x.tx
    .select({ n: count() })
    .from(s.message)
    .innerJoin(s.conversation, eq(s.conversation.id, s.message.conversationId))
    .where(and(eq(s.conversation.contactId, c.id), inArray(s.message.origin, ["automation", "finance"]), gte(s.message.createdAt, day)));
  return n >= x.dailyCap ? skip("day_cap", { cap: x.dailyCap }) : null;
}

/** The actions both engines share run in the first engine's code; its log lines become notes. */
const LINES: [RegExp, string][] = [
  [/do not disturb/, "dnd"], [/no customer/, "no_contact"], [/template missing/, "no_template"], [/empty message/, "empty_text"], [/no WhatsApp number/, "no_number"],
  [/nobody to assign|notify: 0$/, "no_person"], [/nothing to change/, "nothing"], [/unknown type/, "no_type"], [/no request/, "no_card"],
];
async function shared(x: Exec, a: RuleAction): Promise<StepResult & { line: string }> {
  const log: string[] = [];
  await runActions(x.tx, x.ctx.base, [a], 0, log, { random: x.random, now: () => x.ctx.now, baseUrl: x.ctx.baseUrl });
  const line = log.at(-1) ?? "";
  if (!line) return { ...skip("nothing"), line };
  const bad = LINES.find(([re]) => re.test(line));
  if (bad) return { ...skip(bad[1]), line };
  const at = /queued for (\S+)/.exec(line)?.[1];
  const moved = log.some((l) => l.includes("responsible employee has no number"));
  return { ...done(at ? { note: moved ? "queued_chat" : "queued", data: { at } } : {}), line };
}

async function docOf(x: Exec, id = x.ctx.refs.docId) {
  const [d] = id ? await x.tx.select().from(s.finDoc).where(eq(s.finDoc.id, id)) : [];
  return d ?? null;
}
async function docResult(x: Exec, id: string): Promise<StepResult> {
  const d = (await docOf(x, id))!;
  const link = fin.docLink(x.ctx.baseUrl, d.publicToken);
  return done({ refs: { docId: id }, outputs: { id, number: d.number ?? "", total: d.total, link }, data: { docId: id, number: d.number, total: d.total, currency: d.currency } });
}

async function createDoc(x: Exec, kind: "quote" | "invoice"): Promise<StepResult> {
  const c = x.ctx.base.contact;
  if (!c) return skip("no_contact");
  const raw = (x.step.with.lines as DocLineInput[] | undefined) ?? [];
  const f = await getFinanceSettings(x.tx);
  const items = new Map((await x.tx.select().from(s.finItem)).map((i) => [i.id, i]));
  const lines = raw.map((l) => {
    const item = l.itemId ? items.get(l.itemId) : undefined;
    if (l.itemId && !item) throw new StepError("the product or service was deleted");
    const price = fill(x.ctx, l.price) || item?.price;
    if (!price) throw new StepError("a line has no price");
    return { itemId: item?.id ?? null, description: words(x.ctx, l.description) || item?.name || "", qty: fill(x.ctx, l.qty) || "1", unitPrice: price.replace(/,/g, ""), discountPct: 0, taxRate: item?.taxRate ?? f.defaultTaxRate };
  });
  const days = num(x, "days");
  const end = days === undefined ? null : addDays(localDay(x.ctx.tz, x.ctx.now), Math.trunc(days));
  const id = await fin.saveDraft(sys(x), { kind, contactId: c.id, workItemId: x.ctx.refs.workItemId ?? null, lines, notes: say(x, "notes") || null, ...(kind === "invoice" ? { dueDate: end } : { validUntil: end }) });
  return docResult(x, id);
}

export const EXECUTORS: Record<ActionType, (x: Exec) => Promise<StepResult>> = {
  send_text: async (x) => (await mayWrite(x)) ?? shared(x, { type: "send_text", text: String(x.step.with.text ?? ""), from: String(x.step.with.from ?? "") }),
  send_template: async (x) => (await mayWrite(x)) ?? shared(x, { type: "send_template", templateId: String(x.step.with.templateId), from: String(x.step.with.from ?? "") }),
  add_tag: (x) => shared(x, { type: "add_tag", tag: val(x, "tag") }),
  remove_tag: (x) => shared(x, { type: "remove_tag", tag: val(x, "tag") }),
  assign_owner: (x) => shared(x, { type: "assign_owner", userId: String(x.step.with.userId) }),
  create_item: async (x) => {
    const r = await shared(x, { type: "create_item", typeKey: String(x.step.with.typeKey), title: String(x.step.with.title ?? "") || undefined });
    const ref = /#(\d+)/.exec(r.line)?.[1];
    if (!ref) return r;
    const [w] = await x.tx.select({ id: s.workItem.id }).from(s.workItem).where(eq(s.workItem.ref, Number(ref)));
    return done({ refs: { workItemId: w.id }, outputs: { ref: Number(ref) }, data: { ref: Number(ref), workItemId: w.id } });
  },
  move_stage: (x) => shared(x, { type: "move_stage", stage: String(x.step.with.stage) }),
  add_note: (x) => shared(x, { type: "add_note", text: String(x.step.with.text ?? "") }),
  create_task: (x) => shared(x, { type: "create_task", title: String(x.step.with.title ?? ""), assignee: String(x.step.with.assignee), dueHours: num(x, "dueHours") }),
  notify: (x) => shared(x, { type: "notify", users: (x.step.with.users as string[]) ?? [], text: String(x.step.with.text ?? "") }),

  create_quote: (x) => createDoc(x, "quote"),
  create_invoice: (x) => createDoc(x, "invoice"),
  quote_to_invoice: async (x) => {
    const d = await docOf(x);
    return d ? docResult(x, await fin.quoteToInvoice(sys(x), d.id)) : skip("no_doc");
  },
  issue_doc: async (x) => {
    const d = await docOf(x);
    if (!d) return skip("no_doc");
    await fin.issueDoc(sys(x), d.id);
    return docResult(x, d.id);
  },
  send_doc: async (x) => {
    const no = await mayWrite(x);
    if (no) return no;
    const d = await docOf(x);
    if (!d) return skip("no_doc");
    const r = await fin.sendDocWhatsApp(sys(x), d.id, x.ctx.baseUrl, say(x, "text") || undefined);
    return done({ note: "queued", data: { at: r.scheduledAt.toISOString(), docId: d.id } });
  },
  record_payment: async (x) => {
    const d = await docOf(x);
    if (!d) return skip("no_doc");
    const amount = val(x, "amount") || (Number(d.total) - Number(d.paidTotal)).toFixed(3);
    const p = await fin.addPayment(sys(x), { docId: d.id, amount, method: String(x.step.with.method), reference: val(x, "reference") });
    const [row] = await x.tx.select({ number: s.finPayment.number, amount: s.finPayment.amount }).from(s.finPayment).where(eq(s.finPayment.id, p.id));
    return done({ refs: { paymentId: p.id }, outputs: { amount: row.amount, number: row.number ?? "" }, data: { docId: d.id, amount: row.amount, currency: d.currency, number: row.number } });
  },
  send_receipt: async (x) => {
    const no = await mayWrite(x);
    if (no) return no;
    const id = x.ctx.refs.paymentId ?? (x.ctx.refs.docId ? (await lastPayment(x.tx, x.ctx.refs.docId))?.id : undefined);
    if (!id) return skip("no_payment");
    const r = await fin.sendReceiptWhatsApp(sys(x), id, x.ctx.baseUrl);
    return done({ note: "queued", data: { at: r.scheduledAt.toISOString() } });
  },
  create_delivery: async (x) => {
    const d = await docOf(x);
    if (!d) return skip("no_doc");
    const left = (await fin.deliveryStatus(sys(x), d.id)).lines.map((l) => ({ lineId: l.lineId, qty: l.ordered - l.delivered })).filter((l) => l.qty > 0);
    if (!left.length) return skip("nothing");
    return docResult(x, (await fin.createDelivery(sys(x), d.id, { lines: left, notes: say(x, "notes") })).id);
  },
  add_expense: async (x) => {
    const id = await fin.addExpense(sys(x), { accountId: String(x.step.with.accountId), paidFromAccountId: String(x.step.with.paidFromAccountId), net: val(x, "net"), tax: val(x, "tax") || undefined, supplierName: val(x, "supplier"), note: say(x, "notes") });
    const [e] = await x.tx.select({ total: s.finExpense.total, currency: s.finExpense.currency }).from(s.finExpense).where(eq(s.finExpense.id, id));
    return done({ outputs: { total: e.total }, data: { total: e.total, currency: e.currency } });
  },

  if: async (x) => {
    const yes = passes(x.ctx, x.step.match ?? "all", x.step.conditions ?? []);
    return done({ note: yes ? "yes" : "no", branch: yes ? "then" : "else" });
  },
  wait: async (x) => {
    const n = num(x, "amount") ?? 0;
    if (n <= 0) throw new StepError("the waiting time must be more than zero");
    const ms = { minutes: 60e3, hours: 3600e3, days: 86400e3 }[String(x.step.with.unit)] ?? 86400e3;
    return done({ note: "waiting", waitUntil: new Date(x.ctx.now.getTime() + Math.min(n * ms, 366 * 86400e3)) });
  },
  wait_until: async (x) => {
    const day = val(x, "date").slice(0, 10);
    if (!isRealDay(day)) return skip("bad_date");
    const at = zoned(addDays(day, Math.trunc(num(x, "offsetDays") ?? 0)), val(x, "time") || "09:00", x.ctx.tz);
    return at <= x.ctx.now ? done({ note: "past" }) : done({ note: "waiting", waitUntil: at });
  },
  stop: async () => done({ stop: true }),
};
