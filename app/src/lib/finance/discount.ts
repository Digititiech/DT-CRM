import { and, eq, or } from "drizzle-orm";
import { withActor, type Actor, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { emit } from "@/lib/automation/emit";
import type { Permissions } from "@/lib/permissions/features";
import { PRESETS, DEFAULT_PRESET } from "@/lib/permissions/features";
import { toMinor } from "./money";
import { getFinanceSettings } from "./settings";
import { FinanceError } from "./errors-class";

/**
 * How much an employee may take off a quote or an invoice (order of 2027-01-02, item 6). The cap is a percentage of
 * the prices before any discount, over the whole document: a big discount on one line cannot hide from it. It is checked
 * when the document is issued; a draft may hold anything. Managers have no cap, nor do flows and API keys, which a
 * manager set up.
 */
const EPS = 0.0001;

/** All discounts of a saved document together, in percent. */
export function pctOf(d: { subtotal: string; discountTotal: string; currency: string }) {
  const sub = toMinor(d.subtotal, d.currency);
  return sub ? (toMinor(d.discountTotal, d.currency) * 100) / sub : 0;
}

/** May this person approve a colleague's discount? Then they have no cap themselves. */
async function approver(tx: Tx, actor: Actor) {
  if (actor.kind === "system" || actor.role !== "agent") return true;
  const [u] = await tx.select({ p: s.user.permissions }).from(s.user).where(eq(s.user.id, actor.userId));
  const p = (u?.p ?? {}) as Permissions;
  const mine = Object.keys(p).length ? p : PRESETS[DEFAULT_PRESET];
  return mine.finance?.level === "write" && mine.finance.extras?.approve_discount === true;
}

/** The person's cap in percent; null = none. */
export async function discountCap(tx: Tx, actor: Actor): Promise<number | null> {
  if (actor.kind === "system" || (await approver(tx, actor))) return null;
  const [u] = await tx.select({ cap: s.user.maxDiscountPct }).from(s.user).where(eq(s.user.id, actor.userId));
  if (u?.cap !== null && u?.cap !== undefined) return Number(u.cap);
  // Not set yet = 0: the protection is on from the first day, and an admin loosens it on purpose.
  return (await getFinanceSettings(tx)).discountCap ?? 0;
}

type Doc = typeof s.finDoc.$inferSelect;
export type DiscountGate = { cap: number | null; pct: number; over: boolean; approved: boolean; canApprove: boolean };

export async function discountGate(tx: Tx, actor: Actor, d: Doc): Promise<DiscountGate> {
  const cap = await discountCap(tx, actor);
  const pct = pctOf(d);
  const approved = d.discountState === "approved" && d.discountOkPct !== null && pct <= Number(d.discountOkPct) + EPS;
  return { cap, pct, over: cap !== null && pct > cap + EPS, approved, canApprove: await approver(tx, actor) };
}

/** Called while issuing: refuses a discount above the person's cap that no manager approved. */
export async function assertDiscountAllowed(tx: Tx, actor: Actor, d: Doc) {
  const g = await discountGate(tx, actor, d);
  if (g.over && !g.approved) throw new FinanceError(`this discount needs a manager's approval (${round(g.pct)}% > ${g.cap}%)`);
}
export const round = (n: number) => Math.round(n * 100) / 100;

const log = (tx: Tx, actor: Actor, id: string, action: string, data: Record<string, unknown>) =>
  tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "finance", entityId: id, action, data });

/** The employee asks for the discount on a draft, with the reason; managers and whoever may approve are alerted. */
export async function askDiscount(actor: Actor, id: string, reason: string) {
  if (actor.kind !== "user") throw new FinanceError("forbidden");
  const why = reason.trim().slice(0, 500);
  if (!why) throw new FinanceError("give a reason");
  return withActor(actor, async (tx) => {
    const [d] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, id)).for("update");
    if (!d) throw new FinanceError("not found");
    if (d.status !== "draft") throw new FinanceError("already issued");
    const g = await discountGate(tx, actor, d);
    if (!g.over || g.approved) throw new FinanceError("this discount needs no approval");
    await tx.update(s.finDoc).set({ discountReason: why, discountState: "pending", discountAskedBy: actor.userId, discountAskedAt: new Date(), discountDecidedBy: null, discountDecidedAt: null, discountNote: null, discountOkPct: null }).where(eq(s.finDoc.id, id));
    await log(tx, actor, id, "discount.requested", { pct: round(g.pct), cap: g.cap, reason: why });
    const [me] = await tx.select({ name: s.user.name }).from(s.user).where(eq(s.user.id, actor.userId));
    const people = await tx.select({ id: s.user.id, role: s.user.role, p: s.user.permissions }).from(s.user).where(and(eq(s.user.active, true), or(eq(s.user.companyId, actor.companyId))));
    const to = people.filter((u) => u.id !== actor.userId && (u.role !== "agent" || (u.p as Permissions)?.finance?.extras?.approve_discount === true));
    if (to.length) await tx.insert(s.notification).values(to.map((u) => ({ userId: u.id, kind: "discount_asked", title: `طلب موافقة على خصم ${round(g.pct)}%`, body: `${me?.name ?? ""}: ${d.buyer.name ?? ""}. ${why}`, link: `/finance/docs/${id}` })));
    await emit(tx, "discount.requested", { docId: id, contactId: d.contactId, workItemId: d.workItemId });
  });
}

/** A manager's answer. `pct` is the discount they were looking at: an edit in between refuses the answer. */
export async function decideDiscount(actor: Actor, id: string, v: { ok: boolean; pct: number; note?: string }) {
  if (actor.kind !== "user") throw new FinanceError("forbidden");
  return withActor(actor, async (tx) => {
    if (!(await approver(tx, actor))) throw new FinanceError("forbidden");
    const [d] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, id)).for("update");
    if (!d) throw new FinanceError("not found");
    if (d.status !== "draft" || d.discountState !== "pending") throw new FinanceError("this request was already answered");
    const pct = pctOf(d);
    if (Math.abs(pct - v.pct) > 0.01) throw new FinanceError("the document changed; look at it again");
    const note = v.note?.trim().slice(0, 500) || null;
    if (!v.ok && !note) throw new FinanceError("give a reason");
    await tx.update(s.finDoc).set({ discountState: v.ok ? "approved" : "rejected", discountOkPct: v.ok ? pct.toFixed(4) : null, discountDecidedBy: actor.userId, discountDecidedAt: new Date(), discountNote: note }).where(eq(s.finDoc.id, id));
    await log(tx, actor, id, v.ok ? "discount.approved" : "discount.rejected", { pct: round(pct), reason: d.discountReason, note });
    if (d.discountAskedBy) await tx.insert(s.notification).values({ userId: d.discountAskedBy, kind: "discount_answer", title: v.ok ? `وافق المدير على خصم ${round(pct)}%` : `رفض المدير خصم ${round(pct)}%`, body: [d.buyer.name, note].filter(Boolean).join(". "), link: `/finance/docs/${id}` });
    await emit(tx, "discount.decided", { docId: id, contactId: d.contactId, workItemId: d.workItemId, approved: v.ok });
  });
}

/** The story of a document's discounts, newest first, for its page. The audit log itself is for managers only. */
export async function discountNames(tx: Tx, d: Doc) {
  const ids = [d.discountAskedBy, d.discountDecidedBy].filter((x): x is string => !!x);
  const rows = ids.length ? await tx.select({ id: s.user.id, name: s.user.name }).from(s.user).where(or(...ids.map((i) => eq(s.user.id, i)))) : [];
  const n = new Map(rows.map((r) => [r.id, r.name]));
  return { askedBy: d.discountAskedBy ? (n.get(d.discountAskedBy) ?? null) : null, decidedBy: d.discountDecidedBy ? (n.get(d.discountDecidedBy) ?? null) : null };
}
