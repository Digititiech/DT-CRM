import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { getDb, withActor, withSystem, type Actor, type Db, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { emit } from "@/lib/automation/emit";
import { getCompanySettings } from "@/lib/settings/company";
import { calcTotals, fromMinor, toMinor, type DocDiscount, type LineIn } from "./money";
import { getFinanceSettings } from "./settings";
import { getDesign, saveDesign } from "./design";
import { financeGaps } from "./readiness";
import { FinanceError } from "./errors-class";
import { assertDiscountAllowed, pctOf, round } from "./discount";

/** The company's document design (staff pages and preview). */
export async function designFor(actor: Actor) {
  return withActor(actor, async (tx) => ({ design: await getDesign(tx), fin: await getFinanceSettings(tx) }));
}

/**
 * Saves the design. The stamp picture is never taken from the form (a stored file path must not
 * come from the browser): it changes only through setStamp after an upload, or is removed.
 */
export async function saveDesignFor(actor: Actor, raw: unknown, stamp?: { set: string }) {
  if (actor.kind === "user" && actor.role !== "admin") throw new FinanceError("only a company admin");
  return withActor(actor, async (tx) => {
    const current = await getDesign(tx);
    const v = await saveDesign(tx, { ...(raw as object), stamp: stamp ? stamp.set : current.stamp });
    await log(tx, actor, "design", "design.saved", { layout: v.layout });
    return v;
  });
}

/**
 * Bookkeeping core (see docs/accounting-spec.md). Every money change posts a balanced
 * double-entry journal in the same transaction. Issued documents are never edited or deleted:
 * invoices are cancelled by a credit note, payments and expenses are voided with a reason.
 */
export { FinanceError };
export type DocKind = "quote" | "invoice" | "credit_note" | "delivery";

const today = (tz = "Asia/Dubai") => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const uid = (a: Actor) => (a.kind === "user" ? a.userId : null);
const log = (tx: Tx, a: Actor, entityId: string, action: string, data: Record<string, unknown> = {}) =>
  tx.insert(s.auditLog).values({ actorUserId: uid(a), entity: "finance", entityId, action, data });

/* ---------------------------------------------------------------- chart of accounts */

type Seed = [code: string, ar: string, en: string, type: string, kind: string | null];
const CHART: Seed[] = [
  ["1000", "الصندوق (نقد)", "Cash", "asset", "cash"],
  ["1010", "البنك", "Bank", "asset", "bank"],
  ["1100", "الذمم المدينة (العملاء)", "Accounts receivable", "asset", "receivable"],
  ["1200", "ضريبة المدخلات القابلة للاسترداد", "VAT input (recoverable)", "asset", "vat_in"],
  ["2100", "ضريبة المخرجات المستحقة", "VAT output (payable)", "liability", "vat_out"],
  ["3000", "حقوق المالك", "Owner's equity", "equity", "equity"],
  ["4000", "المبيعات والإيرادات", "Sales & revenue", "income", "sales"],
  ["6000", "الإيجار", "Rent", "expense", "expense"],
  ["6010", "الرواتب والأجور", "Salaries & wages", "expense", "expense"],
  ["6020", "التسويق والإعلانات", "Marketing & ads", "expense", "expense"],
  ["6030", "الكهرباء والماء والإنترنت", "Utilities & internet", "expense", "expense"],
  ["6040", "المواصلات والوقود", "Transport & fuel", "expense", "expense"],
  ["6050", "الرسوم الحكومية والتراخيص", "Government fees & licences", "expense", "expense"],
  ["6060", "البرامج والاشتراكات", "Software & subscriptions", "expense", "expense"],
  ["6070", "الرسوم البنكية", "Bank charges", "expense", "expense"],
  ["6080", "الصيانة والإصلاح", "Maintenance & repairs", "expense", "expense"],
  ["6090", "مصروفات أخرى", "Other expenses", "expense", "expense"],
];

/** Seeds the chart of accounts once per company (idempotent). */
export async function ensureChart(tx: Tx) {
  const [any] = await tx.select({ id: s.finAccount.id }).from(s.finAccount).limit(1);
  if (any) return;
  await tx.insert(s.finAccount).values(CHART.map(([code, nameAr, nameEn, type, kind]) => ({ code, nameAr, nameEn, type, kind, system: kind !== "expense" }))).onConflictDoNothing();
}

async function accountOf(tx: Tx, kind: string) {
  await ensureChart(tx);
  const [a] = await tx.select().from(s.finAccount).where(and(eq(s.finAccount.kind, kind), eq(s.finAccount.active, true))).orderBy(asc(s.finAccount.code)).limit(1);
  if (!a) throw new FinanceError(`missing ${kind} account`);
  return a;
}

export async function listAccounts(actor: Actor) {
  return withActor(actor, async (tx) => {
    await ensureChart(tx);
    return tx.select().from(s.finAccount).orderBy(asc(s.finAccount.code));
  });
}

/** Adds an expense category or a cash/bank account. */
export async function addAccount(actor: Actor, v: { nameAr: string; nameEn?: string; type: "expense" | "cash" | "bank" }) {
  if (!v.nameAr.trim()) throw new FinanceError("name required");
  return withActor(actor, async (tx) => {
    await ensureChart(tx);
    const prefix = v.type === "expense" ? "6" : "10";
    const [{ max }] = (await tx.execute<{ max: string | null }>(sql`select max(code) as max from fin_account where code like ${prefix + "%"} and length(code) = 4`)).rows;
    const code = String((Number(max ?? (v.type === "expense" ? "6090" : "1010")) || 0) + (v.type === "expense" ? 10 : 1));
    const [a] = await tx
      .insert(s.finAccount)
      .values({ code, nameAr: v.nameAr.trim(), nameEn: (v.nameEn ?? v.nameAr).trim(), type: v.type === "expense" ? "expense" : "asset", kind: v.type, system: false })
      .returning();
    return a;
  });
}

/* ---------------------------------------------------------------- journal */

type JLine = { accountId: string; debit?: number; credit?: number };
async function post(tx: Tx, cur: string, v: { date: string; source: string; sourceId: string; memo?: string; lines: JLine[] }) {
  const lines = v.lines.filter((l) => (l.debit ?? 0) || (l.credit ?? 0));
  const dr = lines.reduce((a, l) => a + (l.debit ?? 0), 0);
  const cr = lines.reduce((a, l) => a + (l.credit ?? 0), 0);
  if (dr !== cr) throw new FinanceError(`unbalanced entry (${dr} ≠ ${cr})`);
  if (!lines.length) return;
  const [j] = await tx.insert(s.finJournal).values({ currency: cur, date: v.date, source: v.source, sourceId: v.sourceId, memo: v.memo }).returning({ id: s.finJournal.id });
  await tx.insert(s.finJournalLine).values(lines.map((l) => ({ journalId: j.id, accountId: l.accountId, debit: fromMinor(l.debit ?? 0, cur), credit: fromMinor(l.credit ?? 0, cur) })));
}

/** Posts the exact opposite of every entry a source made (for voids and credit notes). */
async function reverse(tx: Tx, cur: string, source: string, sourceId: string, on: string, memo: string, newSource = `${source}.void`) {
  const old = await tx
    .select({ date: s.finJournal.date, accountId: s.finJournalLine.accountId, debit: s.finJournalLine.debit, credit: s.finJournalLine.credit })
    .from(s.finJournalLine)
    .innerJoin(s.finJournal, eq(s.finJournal.id, s.finJournalLine.journalId))
    .where(and(eq(s.finJournal.source, source), eq(s.finJournal.sourceId, sourceId)));
  // Never before the entry it undoes: an entry dated ahead and undone today would leave a balance that never existed.
  const date = old.reduce((d, l) => (l.date > d ? l.date : d), on);
  await post(tx, cur, { date, source: newSource, sourceId, memo, lines: old.map((l) => ({ accountId: l.accountId, debit: toMinor(l.credit, cur), credit: toMinor(l.debit, cur) })) });
}

/* ---------------------------------------------------------------- catalog & suppliers */

export async function listItems(actor: Actor, all = false) {
  return withActor(actor, (tx) => tx.select().from(s.finItem).where(all ? undefined : eq(s.finItem.active, true)).orderBy(asc(s.finItem.name)));
}

export async function saveItem(actor: Actor, v: { id?: string; name: string; description?: string; unit?: string; price: string; taxRate: string; active?: boolean }) {
  if (!v.name.trim()) throw new FinanceError("name required");
  return withActor(actor, async (tx) => {
    const cur = (await getCompanySettings(tx)).region.currency;
    const row = { name: v.name.trim().slice(0, 200), description: v.description?.trim() || null, unit: v.unit?.trim() || null, price: fromMinor(toMinor(v.price, cur), cur), taxRate: String(Number(v.taxRate) || 0), active: v.active ?? true };
    if (v.id) return (await tx.update(s.finItem).set(row).where(eq(s.finItem.id, v.id)).returning())[0];
    return (await tx.insert(s.finItem).values(row).returning())[0];
  });
}

export async function listSuppliers(actor: Actor) {
  return withActor(actor, (tx) => tx.select().from(s.finSupplier).orderBy(asc(s.finSupplier.name)));
}

/* ---------------------------------------------------------------- documents */

export type DraftInput = {
  id?: string;
  kind: "quote" | "invoice";
  contactId: string;
  workItemId?: string | null;
  lines: (LineIn & { description: string; itemId?: string | null })[];
  issueDate?: string | null;
  dueDate?: string | null;
  validUntil?: string | null;
  notes?: string | null;
  terms?: string | null;
  buyerTrn?: string | null;
  buyerAddress?: string | null;
  /** Off the whole document, after the lines' own discounts and before tax. */
  discount?: DocDiscount;
  /** Why; kept inside the company, never printed. */
  discountReason?: string | null;
};

async function ctxOf(tx: Tx) {
  const cs = await getCompanySettings(tx);
  const fin = await getFinanceSettings(tx);
  return { cur: cs.region.currency, tz: cs.region.timeZone, fin, company: cs.company };
}

/** Creates or updates a draft (only drafts can change). Totals are computed here, never trusted from the client. */
export async function saveDraft(actor: Actor, v: DraftInput) {
  if (!v.lines.length) throw new FinanceError("add at least one line");
  if (v.lines.some((l) => !l.description?.trim())) throw new FinanceError("every line needs a description");
  return withActor(actor, async (tx) => {
    const { cur, fin } = await ctxOf(tx);
    const [contact] = await tx.select().from(s.contact).where(eq(s.contact.id, v.contactId));
    if (!contact) throw new FinanceError("customer not found");
    const taxed = fin.vatRegistered;
    const t = calcTotals(v.lines, cur, taxed, v.discount);
    const head = {
      contactId: contact.id,
      workItemId: v.workItemId || null,
      currency: cur,
      taxInvoice: taxed,
      buyer: { name: contact.name ?? "", phone: contact.phone.startsWith("tenant-") ? "" : contact.phone, email: contact.email ?? "", trn: v.buyerTrn?.trim() || "", address: v.buyerAddress?.trim() || "" },
      issueDate: v.issueDate || null,
      dueDate: v.kind === "invoice" ? v.dueDate || null : null,
      validUntil: v.kind === "quote" ? v.validUntil || null : null,
      subtotal: fromMinor(t.subtotal, cur),
      discountTotal: fromMinor(t.discount, cur),
      discountKind: v.discount?.kind ?? ("pct" as const),
      discountValue: v.discount?.kind === "amount" ? fromMinor(toMinor(v.discount.value, cur), cur) : String(Number(v.discount?.value || 0)),
      docDiscount: fromMinor(t.docDiscount, cur),
      discountReason: v.discountReason?.trim().slice(0, 500) || null,
      taxTotal: fromMinor(t.tax, cur),
      total: fromMinor(t.total, cur),
      notes: v.notes?.trim() || null,
      terms: v.terms?.trim() || null,
      updatedAt: new Date(),
    };
    let id = v.id;
    if (id) {
      const [d] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, id)).for("update");
      if (!d) throw new FinanceError("not found");
      if (d.status !== "draft") throw new FinanceError("only drafts can be edited; an issued document is cancelled with a credit note");
      // A manager answered about the discount they saw: a bigger one, or any change while they are still looking, asks again.
      const keep = d.discountState === "approved" ? t.discountPct <= Number(d.discountOkPct) + 0.0001 : d.discountState === "pending" && Math.abs(t.discountPct - pctOf(d)) < 0.0001;
      const again = d.discountState && !keep ? { discountState: null, discountOkPct: null, discountDecidedBy: null, discountDecidedAt: null, discountNote: null } : {};
      await tx.update(s.finDoc).set({ ...head, discountReason: head.discountReason ?? d.discountReason, ...again }).where(eq(s.finDoc.id, id));
      await tx.delete(s.finDocLine).where(eq(s.finDocLine.docId, id));
    } else {
      const [d] = await tx.insert(s.finDoc).values({ ...head, kind: v.kind, publicToken: randomBytes(18).toString("base64url"), createdBy: uid(actor) }).returning({ id: s.finDoc.id });
      id = d.id;
    }
    await tx.insert(s.finDocLine).values(
      v.lines.map((l, i) => ({
        docId: id!,
        position: i,
        itemId: l.itemId || null,
        description: l.description.trim().slice(0, 500),
        qty: String(Number(l.qty)),
        unitPrice: fromMinor(toMinor(l.unitPrice, cur), cur),
        discountPct: toMinor(l.discountAmount, cur) > 0 ? "0" : String(Number(l.discountPct || 0)),
        discountAmount: fromMinor(toMinor(l.discountAmount, cur), cur),
        taxRate: String(taxed ? Number(l.taxRate || 0) : 0),
        net: fromMinor(t.lines[i].net, cur),
        tax: fromMinor(t.lines[i].tax, cur),
      })),
    );
    return id!;
  });
}

async function nextNumber(tx: Tx, kind: DocKind | "receipt", prefix: string, date: string) {
  await tx.insert(s.finCounter).values({ kind }).onConflictDoNothing();
  // Row lock: two issues at once can never get the same number, and no number is skipped.
  const [{ next }] = (await tx.execute<{ next: number }>(sql`update fin_counter set next = next + 1 where company_id = app.cid() and kind = ${kind} returning next - 1 as next`)).rows;
  return `${prefix}-${date.slice(0, 4)}-${String(next).padStart(4, "0")}`;
}

/** The company's side of a document as its settings say now; frozen into the document when it is issued. */
async function sellerNow(tx: Tx) {
  const { fin, company } = await ctxOf(tx);
  const [co] = await tx.select({ name: s.company.name }).from(s.company).where(eq(s.company.id, sql`app.cid()`));
  return { name: company.legalNameAr || company.legalNameEn || co?.name || "", nameEn: company.legalNameEn || "", trn: fin.vatRegistered ? fin.trn : "", address: company.address || "", phone: company.phone || "", email: company.email || "", logo: company.logo || "", bank: fin.bankDetails };
}

/**
 * Issues a draft: gives it its number, freezes seller and buyer, and for an invoice posts
 * Dr receivables / Cr sales / Cr VAT output.
 */
export async function issueDoc(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const [d] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, id)).for("update");
    if (!d) throw new FinanceError("not found");
    if (d.status !== "draft") throw new FinanceError("already issued");
    const { cur, tz, fin } = await ctxOf(tx);
    const gaps = await financeGaps(tx);
    if (gaps.length) throw new FinanceError(`complete the invoicing setup first: ${gaps.join(", ")}`);
    if (d.currency !== cur) throw new FinanceError("the company's currency changed since this draft; open it, check the prices and save it again");
    if (d.taxInvoice !== fin.vatRegistered) throw new FinanceError("the tax setting changed since this draft; open it, check the tax and save it again");
    await assertDiscountAllowed(tx, actor, d);
    const date = d.issueDate ?? today(tz);
    const number = await nextNumber(tx, d.kind as DocKind, d.kind === "quote" ? fin.quotePrefix : fin.invoicePrefix, date);
    const seller = await sellerNow(tx);
    const patch: Partial<typeof s.finDoc.$inferInsert> = { number, seller, issueDate: date, status: d.kind === "quote" ? "sent" : "issued", terms: d.terms ?? (fin.terms || null), notes: d.notes ?? (fin.notes || null), updatedAt: new Date() };
    if (d.kind === "invoice") patch.dueDate = d.dueDate ?? addDays(date, fin.paymentTermsDays);
    if (d.kind === "quote") patch.validUntil = d.validUntil ?? addDays(date, fin.quoteValidDays);
    await tx.update(s.finDoc).set(patch).where(eq(s.finDoc.id, id));
    if (d.kind === "invoice") {
      const ar = await accountOf(tx, "receivable");
      const sales = await accountOf(tx, "sales");
      const vat = await accountOf(tx, "vat_out");
      const total = toMinor(d.total, cur);
      const tax = toMinor(d.taxTotal, cur);
      await post(tx, cur, { date, source: "invoice", sourceId: id, memo: number, lines: [{ accountId: ar.id, debit: total }, { accountId: sales.id, credit: total - tax }, { accountId: vat.id, credit: tax }] });
    }
    await log(tx, actor, id, `${d.kind}.issued`, { number, total: d.total, ...(toMinor(d.discountTotal, cur) > 0 ? { discount: d.discountTotal, discountPct: round(pctOf(d)), discountReason: d.discountReason, discountApprovedBy: d.discountState === "approved" ? d.discountDecidedBy : null } : {}) });
    await emit(tx, d.kind === "quote" ? "quote.sent" : "invoice.issued", { docId: id, contactId: d.contactId, workItemId: d.workItemId });
    return number;
  });
}

export async function deleteDraft(actor: Actor, id: string) {
  await withActor(actor, async (tx) => {
    const [d] = await tx.select({ status: s.finDoc.status }).from(s.finDoc).where(eq(s.finDoc.id, id));
    if (!d) throw new FinanceError("not found");
    if (d.status !== "draft") throw new FinanceError("issued documents are never deleted; cancel an invoice with a credit note");
    await tx.delete(s.finDoc).where(eq(s.finDoc.id, id));
  });
}

/** A quote becomes a draft invoice with the same lines (the quote is marked accepted if it wasn't). */
export async function quoteToInvoice(actor: Actor, quoteId: string) {
  const q = await getDoc(actor, quoteId);
  if (q.doc.kind !== "quote") throw new FinanceError("not a quote");
  if (q.doc.status === "draft") throw new FinanceError("issue the quote first");
  if (q.doc.status === "rejected") throw new FinanceError("the customer rejected this quote");
  const [already] = await withActor(actor, (tx) => tx.select({ id: s.finDoc.id }).from(s.finDoc).where(and(eq(s.finDoc.sourceDocId, quoteId), eq(s.finDoc.kind, "invoice"))));
  if (already) return already.id;
  if (!q.doc.contactId) throw new FinanceError("the customer of this quote was deleted");
  const id = await saveDraft(actor, {
    kind: "invoice",
    contactId: q.doc.contactId,
    workItemId: q.doc.workItemId,
    lines: q.lines.map((l) => ({ description: l.description, itemId: l.itemId, qty: l.qty, unitPrice: l.unitPrice, discountPct: l.discountPct, discountAmount: l.discountAmount, taxRate: l.taxRate })),
    discount: { kind: q.doc.discountKind, value: q.doc.discountValue },
    discountReason: q.doc.discountReason,
    notes: q.doc.notes,
    terms: q.doc.terms,
    buyerTrn: q.doc.buyer.trn,
    buyerAddress: q.doc.buyer.address,
  });
  await withActor(actor, async (tx) => {
    // The customer was offered this discount already: the invoice made from the quote is not asked about again.
    await tx.update(s.finDoc).set({ sourceDocId: quoteId, ...(pctOf(q.doc) > 0 ? { discountState: "approved" as const, discountOkPct: pctOf(q.doc).toFixed(4) } : {}), discountDecidedBy: q.doc.discountDecidedBy, discountDecidedAt: q.doc.discountDecidedAt }).where(eq(s.finDoc.id, id));
    if (q.doc.status !== "accepted") await tx.update(s.finDoc).set({ status: "accepted", acceptedAt: new Date(), acceptedBy: "staff", acceptedMethod: "staff" }).where(eq(s.finDoc.id, quoteId));
  });
  return id;
}

export async function setQuoteOutcome(actor: Actor, id: string, outcome: "accepted" | "rejected", reason?: string) {
  await withActor(actor, async (tx) => {
    const [d] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, id));
    if (!d || d.kind !== "quote") throw new FinanceError("not a quote");
    if (d.status !== "sent") throw new FinanceError("only a sent quote can be accepted or rejected");
    await tx
      .update(s.finDoc)
      .set(outcome === "accepted" ? { status: "accepted", acceptedAt: new Date(), acceptedBy: "staff", acceptedMethod: "staff" } : { status: "rejected", rejectedAt: new Date(), rejectReason: reason?.trim() || null })
      .where(eq(s.finDoc.id, id));
    await emit(tx, outcome === "accepted" ? "quote.accepted" : "quote.rejected", { docId: id, contactId: d.contactId, workItemId: d.workItemId });
  });
}

export async function recordDelivery(actor: Actor, id: string, note?: string) {
  await withActor(actor, async (tx) => {
    const [d] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, id));
    if (!d || d.kind !== "invoice" || d.status === "draft" || d.status === "void") throw new FinanceError("only an issued invoice can be marked delivered");
    await tx.update(s.finDoc).set({ deliveredAt: new Date(), deliveryNote: note?.trim() || null, updatedAt: new Date() }).where(eq(s.finDoc.id, id));
  });
}

/* ---------------------------------------------------------------- payments */

export const METHODS = ["cash", "bank_transfer", "card", "cheque", "online", "other"] as const;

async function refreshPaid(tx: Tx, docId: string, cur: string, paymentId?: string) {
  const [{ paid }] = (await tx.execute<{ paid: string }>(sql`select coalesce(sum(amount), 0) as paid from fin_payment where doc_id = ${docId} and voided_at is null`)).rows;
  const [d] = await tx.select({ total: s.finDoc.total, status: s.finDoc.status, contactId: s.finDoc.contactId, workItemId: s.finDoc.workItemId }).from(s.finDoc).where(eq(s.finDoc.id, docId));
  const p = toMinor(paid, cur);
  const status = p <= 0 ? "issued" : p >= toMinor(d.total, cur) ? "paid" : "partially_paid";
  await tx.update(s.finDoc).set({ paidTotal: fromMinor(p, cur), status, updatedAt: new Date() }).where(eq(s.finDoc.id, docId));
  if (status === "paid" && d.status !== "paid") await emit(tx, "invoice.paid", { docId, paymentId, contactId: d.contactId, workItemId: d.workItemId });
  return status;
}

/** Records money received against an invoice: Dr cash/bank / Cr receivables. Never more than the balance. */
export async function addPayment(actor: Actor, v: { docId: string; amount: string; date?: string; method: string; reference?: string; accountId?: string; note?: string }) {
  if (!(METHODS as readonly string[]).includes(v.method)) throw new FinanceError("unknown payment method");
  return withActor(actor, async (tx) => {
    const { tz, fin } = await ctxOf(tx);
    const [d] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, v.docId)).for("update");
    if (!d || d.kind !== "invoice") throw new FinanceError("payments are recorded on invoices");
    const cur = d.currency; // an older invoice keeps its own currency
    if (d.status === "draft") throw new FinanceError("issue the invoice first");
    if (d.status === "void") throw new FinanceError("this invoice was cancelled");
    const amount = toMinor(v.amount, cur);
    const balance = toMinor(d.total, cur) - toMinor(d.paidTotal, cur);
    if (amount <= 0) throw new FinanceError("the amount must be more than zero");
    if (amount > balance) throw new FinanceError(`the amount is more than what is left to pay (${fromMinor(balance, cur)})`);
    const into = v.accountId ? (await tx.select().from(s.finAccount).where(eq(s.finAccount.id, v.accountId)))[0] : await accountOf(tx, v.method === "cash" ? "cash" : "bank");
    if (!into || (into.kind !== "cash" && into.kind !== "bank")) throw new FinanceError("choose a cash or bank account");
    const date = v.date || today(tz);
    const [p] = await tx
      .insert(s.finPayment)
      .values({
        docId: d.id,
        amount: fromMinor(amount, cur),
        date,
        method: v.method,
        reference: v.reference?.trim() || null,
        accountId: into.id,
        note: v.note?.trim() || null,
        createdBy: uid(actor),
        number: await nextNumber(tx, "receipt", fin.receiptPrefix, date),
        publicToken: randomBytes(18).toString("base64url"),
      })
      .returning({ id: s.finPayment.id });
    const ar = await accountOf(tx, "receivable");
    await post(tx, cur, { date, source: "payment", sourceId: p.id, memo: d.number ?? "", lines: [{ accountId: into.id, debit: amount }, { accountId: ar.id, credit: amount }] });
    const status = await refreshPaid(tx, d.id, cur, p.id);
    const ev = { docId: d.id, paymentId: p.id, contactId: d.contactId, workItemId: d.workItemId };
    await emit(tx, "payment.received", ev);
    if (status === "partially_paid") await emit(tx, "invoice.partially_paid", ev);
    await log(tx, actor, d.id, "payment.added", { number: d.number, amount: fromMinor(amount, cur), method: v.method });
    return { id: p.id, status };
  });
}

export async function voidPayment(actor: Actor, paymentId: string, reason: string) {
  if (!reason?.trim()) throw new FinanceError("give a reason");
  return withActor(actor, async (tx) => {
    const { tz } = await ctxOf(tx);
    const [p] = await tx.select().from(s.finPayment).where(eq(s.finPayment.id, paymentId)).for("update");
    if (!p) throw new FinanceError("not found");
    const [{ cur }] = await tx.select({ cur: s.finDoc.currency }).from(s.finDoc).where(eq(s.finDoc.id, p.docId));
    if (p.voidedAt) throw new FinanceError("already voided");
    await tx.update(s.finPayment).set({ voidedAt: new Date(), voidReason: reason.trim() }).where(eq(s.finPayment.id, paymentId));
    await reverse(tx, cur, "payment", paymentId, today(tz), `void: ${reason.trim()}`);
    await log(tx, actor, p.docId, "payment.voided", { amount: p.amount, reason: reason.trim() });
    return refreshPaid(tx, p.docId, cur);
  });
}

/**
 * Cancels an issued invoice with a full credit note (its own number), reversing its entry.
 * Payments on it must be voided first (refunds are a later phase).
 */
export async function creditNote(actor: Actor, invoiceId: string, reason: string) {
  if (!reason?.trim()) throw new FinanceError("give a reason");
  return withActor(actor, async (tx) => {
    const { tz, fin } = await ctxOf(tx);
    const [d] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, invoiceId)).for("update");
    if (!d || d.kind !== "invoice") throw new FinanceError("not an invoice");
    const cur = d.currency;
    if (d.status === "draft") throw new FinanceError("a draft is deleted, not credited");
    if (d.status === "void") throw new FinanceError("already cancelled");
    if (toMinor(d.paidTotal, cur) > 0) throw new FinanceError("void the payments on this invoice first");
    const date = today(tz);
    const number = await nextNumber(tx, "credit_note", fin.creditPrefix, date);
    const [cn] = await tx
      .insert(s.finDoc)
      .values({ kind: "credit_note", number, status: "issued", contactId: d.contactId, workItemId: d.workItemId, sourceDocId: d.id, buyer: d.buyer, seller: d.seller, issueDate: date, currency: d.currency, taxInvoice: d.taxInvoice, subtotal: d.subtotal, discountTotal: d.discountTotal, discountKind: d.discountKind, discountValue: d.discountValue, docDiscount: d.docDiscount, taxTotal: d.taxTotal, total: d.total, notes: reason.trim(), publicToken: randomBytes(18).toString("base64url"), createdBy: uid(actor) })
      .returning({ id: s.finDoc.id });
    const lines = await tx.select().from(s.finDocLine).where(eq(s.finDocLine.docId, d.id));
    if (lines.length) await tx.insert(s.finDocLine).values(lines.map(({ id: _id, companyId: _c, docId: _d, ...l }) => ({ ...l, docId: cn.id })));
    await tx.update(s.finDoc).set({ status: "void", voidedAt: new Date(), voidReason: reason.trim(), updatedAt: new Date() }).where(eq(s.finDoc.id, d.id));
    await reverse(tx, cur, "invoice", d.id, date, `${number}: ${reason.trim()}`, "credit_note");
    await emit(tx, "credit_note.issued", { docId: cn.id, invoiceId: d.id, contactId: d.contactId, workItemId: d.workItemId });
    await log(tx, actor, d.id, "invoice.credited", { invoice: d.number, creditNote: number, reason: reason.trim() });
    return { id: cn.id, number };
  });
}

/* ---------------------------------------------------------------- expenses */

export async function addExpense(actor: Actor, v: { docId?: string | null; date?: string; accountId: string; paidFromAccountId: string; net: string; tax?: string; supplierName?: string; supplierTrn?: string; reference?: string; note?: string; attachment?: { path: string; mime: string; name: string } | null }) {
  return withActor(actor, async (tx) => {
    const { cur, tz, fin } = await ctxOf(tx);
    const [acc] = await tx.select().from(s.finAccount).where(eq(s.finAccount.id, v.accountId));
    if (!acc || acc.type !== "expense") throw new FinanceError("choose an expense category");
    const [from] = await tx.select().from(s.finAccount).where(eq(s.finAccount.id, v.paidFromAccountId));
    if (!from || (from.kind !== "cash" && from.kind !== "bank")) throw new FinanceError("choose the cash or bank account it was paid from");
    const net = toMinor(v.net, cur);
    const tax = fin.vatRegistered ? toMinor(v.tax || 0, cur) : 0;
    if (net <= 0) throw new FinanceError("the amount must be more than zero");
    if (tax < 0) throw new FinanceError("VAT cannot be negative");
    const date = v.date || today(tz);
    const docId = v.docId ? await jobInvoice(tx, v.docId, cur) : null;
    let supplierId: string | null = null;
    const name = v.supplierName?.trim();
    if (name) {
      const [sup] = await tx.select({ id: s.finSupplier.id }).from(s.finSupplier).where(eq(s.finSupplier.name, name));
      supplierId = sup?.id ?? (await tx.insert(s.finSupplier).values({ name, trn: v.supplierTrn?.trim() || null }).returning({ id: s.finSupplier.id }))[0].id;
    }
    const [e] = await tx
      .insert(s.finExpense)
      .values({ docId, date, accountId: acc.id, paidFromAccountId: from.id, net: fromMinor(net, cur), tax: fromMinor(tax, cur), total: fromMinor(net + tax, cur), currency: cur, supplierId, supplierName: name || null, supplierTrn: v.supplierTrn?.trim() || null, reference: v.reference?.trim() || null, note: v.note?.trim() || null, attachmentPath: v.attachment?.path ?? null, attachmentMime: v.attachment?.mime ?? null, attachmentName: v.attachment?.name ?? null, createdBy: uid(actor) })
      .returning({ id: s.finExpense.id });
    const vatIn = tax ? await accountOf(tx, "vat_in") : null;
    await post(tx, cur, { date, source: "expense", sourceId: e.id, memo: name ?? acc.nameAr, lines: [{ accountId: acc.id, debit: net }, ...(vatIn ? [{ accountId: vatIn.id, debit: tax }] : []), { accountId: from.id, credit: net + tax }] });
    await emit(tx, "expense.created", { expenseId: e.id, total: fromMinor(net + tax, cur) });
    return e.id;
  });
}

/** Checks that an expense can be tied to this document: an issued or draft invoice of the company. */
async function jobInvoice(tx: Tx, docId: string, cur: string) {
  const [d] = await tx.select({ id: s.finDoc.id, kind: s.finDoc.kind, currency: s.finDoc.currency }).from(s.finDoc).where(eq(s.finDoc.id, docId));
  if (!d || d.kind !== "invoice") throw new FinanceError("an expense is tied to an invoice");
  if (d.currency !== cur) throw new FinanceError("the invoice and the expense are in different currencies");
  return d.id;
}

/** Ties an existing expense to an invoice, or unties it (null). The books do not change. */
export async function linkExpense(actor: Actor, expenseId: string, docId: string | null) {
  await withActor(actor, async (tx) => {
    const [e] = await tx.select({ id: s.finExpense.id, docId: s.finExpense.docId, currency: s.finExpense.currency }).from(s.finExpense).where(eq(s.finExpense.id, expenseId));
    if (!e) throw new FinanceError("not found");
    const to = docId ? await jobInvoice(tx, docId, e.currency) : null;
    await tx.update(s.finExpense).set({ docId: to }).where(eq(s.finExpense.id, expenseId));
    await log(tx, actor, expenseId, "expense.linked", { from: e.docId, to });
  });
}

/**
 * Profit of jobs (invoices): revenue before VAT (0 once cancelled by a credit note) minus the
 * net of the expenses tied to it (voided ones left out). One invoice, or the invoices issued
 * in the period.
 */
export async function jobProfit(actor: Actor, f: { docId?: string; from?: string; to?: string; currency?: string } = {}) {
  return withActor(actor, async (tx) => {
    const own = f.docId ? (await tx.select({ c: s.finDoc.currency }).from(s.finDoc).where(eq(s.finDoc.id, f.docId)))[0]?.c : undefined;
    const cur = own ?? f.currency ?? (await ctxOf(tx)).cur;
    const rows = (
      await tx.execute<{ id: string; number: string | null; status: string; buyer: { name?: string }; issue_date: string | null; work_item_id: string | null; revenue: string; costs: string; n: number }>(sql`
        select d.id, d.number, d.status, d.buyer, d.issue_date, d.work_item_id,
          (case when d.status = 'void' then 0 else d.subtotal - d.discount_total end)::text as revenue,
          coalesce((select sum(e.net) from fin_expense e where e.doc_id = d.id and e.voided_at is null), 0)::text as costs,
          (select count(*)::int from fin_expense e where e.doc_id = d.id and e.voided_at is null) as n
        from fin_doc d
        where d.kind = 'invoice' and d.status <> 'draft' and d.currency = ${cur}
          ${f.docId ? sql`and d.id = ${f.docId}` : sql``}
          ${f.from && !f.docId ? sql`and coalesce(d.issue_date, d.created_at::date) >= ${f.from}` : sql``}
          ${f.to && !f.docId ? sql`and coalesce(d.issue_date, d.created_at::date) <= ${f.to}` : sql``}
        order by d.issue_date desc nulls last, d.created_at desc
        limit 500`)
    ).rows;
    return rows.map((r) => {
      const revenue = toMinor(r.revenue, cur);
      const costs = toMinor(r.costs, cur);
      const profit = revenue - costs;
      return { id: r.id, number: r.number, status: r.status, customer: r.buyer?.name ?? "", issueDate: r.issue_date, workItemId: r.work_item_id, revenue, costs, profit, margin: revenue > 0 ? Math.round((profit / revenue) * 1000) / 10 : null, expenses: r.n };
    });
  });
}

/** The expenses tied to one invoice, and the company's untied ones that could be tied to it. */
export async function jobExpenses(actor: Actor, docId: string) {
  return withActor(actor, async (tx) => {
    const tied = await tx
      .select({ e: s.finExpense, account: s.finAccount.nameAr, accountEn: s.finAccount.nameEn })
      .from(s.finExpense)
      .innerJoin(s.finAccount, eq(s.finAccount.id, s.finExpense.accountId))
      .where(eq(s.finExpense.docId, docId))
      .orderBy(desc(s.finExpense.date));
    const [doc] = await tx.select({ cur: s.finDoc.currency }).from(s.finDoc).where(eq(s.finDoc.id, docId));
    const free = await tx
      .select({ id: s.finExpense.id, date: s.finExpense.date, net: s.finExpense.net, supplierName: s.finExpense.supplierName, note: s.finExpense.note, account: s.finAccount.nameAr })
      .from(s.finExpense)
      .innerJoin(s.finAccount, eq(s.finAccount.id, s.finExpense.accountId))
      .where(sql`${s.finExpense.docId} is null and ${s.finExpense.voidedAt} is null and ${s.finExpense.currency} = ${doc?.cur ?? ""}`)
      .orderBy(desc(s.finExpense.date))
      .limit(100);
    return { tied, free };
  });
}

/** Invoices an expense can be tied to (newest first), for the expense form. */
export async function invoiceChoices(actor: Actor) {
  return withActor(actor, async (tx) => {
    const { cur } = await ctxOf(tx);
    return tx
      .select({ id: s.finDoc.id, number: s.finDoc.number, buyer: s.finDoc.buyer })
      .from(s.finDoc)
      .where(sql`${s.finDoc.kind} = 'invoice' and ${s.finDoc.status} not in ('draft', 'void') and ${s.finDoc.currency} = ${cur}`)
      .orderBy(desc(s.finDoc.createdAt))
      .limit(300);
  });
}

export async function voidExpense(actor: Actor, id: string, reason: string) {
  if (!reason?.trim()) throw new FinanceError("give a reason");
  await withActor(actor, async (tx) => {
    const { tz } = await ctxOf(tx);
    const [e] = await tx.select().from(s.finExpense).where(eq(s.finExpense.id, id)).for("update");
    if (!e) throw new FinanceError("not found");
    if (e.voidedAt) throw new FinanceError("already voided");
    await tx.update(s.finExpense).set({ voidedAt: new Date(), voidReason: reason.trim() }).where(eq(s.finExpense.id, id));
    await reverse(tx, e.currency, "expense", id, today(tz), `void: ${reason.trim()}`);
    await log(tx, actor, id, "expense.voided", { total: e.total, reason: reason.trim() });
  });
}

export async function listExpenses(actor: Actor, f: { from?: string; to?: string; accountId?: string } = {}) {
  return withActor(actor, (tx) =>
    tx
      .select({ e: s.finExpense, account: s.finAccount.nameAr, accountEn: s.finAccount.nameEn, invoice: s.finDoc.number })
      .from(s.finExpense)
      .innerJoin(s.finAccount, eq(s.finAccount.id, s.finExpense.accountId))
      .leftJoin(s.finDoc, eq(s.finDoc.id, s.finExpense.docId))
      .where(and(f.from ? sql`${s.finExpense.date} >= ${f.from}` : undefined, f.to ? sql`${s.finExpense.date} <= ${f.to}` : undefined, f.accountId ? eq(s.finExpense.accountId, f.accountId) : undefined))
      .orderBy(desc(s.finExpense.date), desc(s.finExpense.createdAt))
      .limit(500),
  );
}

/* ---------------------------------------------------------------- reading */

export async function getDoc(actor: Actor, id: string) {
  return withActor(actor, async (tx) => readDoc(tx, id));
}

async function readDoc(tx: Tx, id: string) {
  const [doc] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, id));
  if (!doc) throw new FinanceError("not found");
  // A draft is previewed as it would be printed today; nothing of this is saved before it is issued.
  if (doc.status === "draft") doc.seller = await sellerNow(tx);
  const lines = await tx.select().from(s.finDocLine).where(eq(s.finDocLine.docId, id)).orderBy(asc(s.finDocLine.position));
  const payments = await tx.select({ p: s.finPayment, account: s.finAccount.nameAr }).from(s.finPayment).innerJoin(s.finAccount, eq(s.finAccount.id, s.finPayment.accountId)).where(eq(s.finPayment.docId, id)).orderBy(asc(s.finPayment.createdAt));
  const related = await tx
      .select({ id: s.finDoc.id, kind: s.finDoc.kind, number: s.finDoc.number, status: s.finDoc.status })
      .from(s.finDoc)
      .where(sql`${s.finDoc.sourceDocId} = ${id} OR ${s.finDoc.id} = ${doc.sourceDocId ?? sql`NULL`}`);
  return { doc, lines, payments, related };
}

export type DocFilter = { kind: DocKind; status?: string; q?: string; contactId?: string; workItemId?: string; from?: string; to?: string };

/** Lists documents; "overdue" is an issued or partly paid invoice past its due date. */
export async function listDocs(actor: Actor, f: DocFilter, tz = "Asia/Dubai") {
  return withActor(actor, async (tx) => {
    const t = today(tz);
    const st =
      f.status === "overdue"
        ? sql`${s.finDoc.status} in ('issued','partially_paid') and ${s.finDoc.dueDate} < ${t}`
        : f.status === "open"
          ? sql`${s.finDoc.status} in ('issued','partially_paid')`
          : f.status
            ? eq(s.finDoc.status, f.status)
            : undefined;
    const q = f.q?.trim();
    return tx
      .select()
      .from(s.finDoc)
      .where(
        and(
          eq(s.finDoc.kind, f.kind),
          st,
          f.contactId ? eq(s.finDoc.contactId, f.contactId) : undefined,
          f.workItemId ? eq(s.finDoc.workItemId, f.workItemId) : undefined,
          f.from ? sql`coalesce(${s.finDoc.issueDate}, ${s.finDoc.createdAt}::date) >= ${f.from}` : undefined,
          f.to ? sql`coalesce(${s.finDoc.issueDate}, ${s.finDoc.createdAt}::date) <= ${f.to}` : undefined,
          q ? sql`(${s.finDoc.number} ilike ${"%" + q + "%"} or ${s.finDoc.buyer}->>'name' ilike ${"%" + q + "%"} ${q.replace(/\D/g, "").length >= 3 ? sql`or ${s.finDoc.buyer}->>'phone' ilike ${"%" + q.replace(/\D/g, "") + "%"}` : sql``})` : undefined,
        ),
      )
      .orderBy(desc(s.finDoc.createdAt))
      .limit(300);
  });
}

/** Documents linked to a card or a customer (for their pages). */
export async function docsFor(actor: Actor, by: { workItemId?: string; contactId?: string }) {
  return withActor(actor, (tx) =>
    tx
      .select({ id: s.finDoc.id, kind: s.finDoc.kind, number: s.finDoc.number, status: s.finDoc.status, total: s.finDoc.total, paidTotal: s.finDoc.paidTotal, currency: s.finDoc.currency, createdAt: s.finDoc.createdAt })
      .from(s.finDoc)
      .where(by.workItemId ? eq(s.finDoc.workItemId, by.workItemId) : eq(s.finDoc.contactId, by.contactId!))
      .orderBy(desc(s.finDoc.createdAt))
      .limit(50),
  );
}

/* ---------------------------------------------------------------- customer's public page */

export async function docByToken(token: string, db: Db = getDb(), markViewed = true) {
  if (!/^[\w-]{20,40}$/.test(token)) return null;
  const r = (await db.execute<{ company_id: string; doc_id: string }>(sql`select * from app.fin_doc_by_token(${token})`)).rows[0];
  if (!r) return null;
  return withSystem(
    r.company_id,
    async (tx) => {
      const out = await readDoc(tx, r.doc_id);
      if (markViewed && !out.doc.viewedAt) await tx.update(s.finDoc).set({ viewedAt: new Date() }).where(eq(s.finDoc.id, r.doc_id));
      const fin = await getFinanceSettings(tx);
      return { ...out, companyId: r.company_id, dateFormat: (await getCompanySettings(tx)).region.dateFormat, design: await getDesign(tx), acceptRule: out.doc.kind === "delivery" ? fin.deliveryConfirm : fin.quoteAcceptance };
    },
    db,
  );
}

/** A drawn signature as a PNG data URL (kept small: about 150 KB at most). */
const SIGNATURE = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;

/**
 * The customer answers from the link: accepts or rejects a quote, or confirms a delivery.
 * Acceptance is by drawn signature or by the link button, as the company allows; the method
 * is recorded and printed on the document.
 */
export async function respondByToken(token: string, v: { accept: boolean; name?: string; reason?: string; signature?: string | null }, db: Db = getDb()) {
  const r = (await db.execute<{ company_id: string; doc_id: string }>(sql`select * from app.fin_doc_by_token(${token})`)).rows[0];
  if (!r) throw new FinanceError("not found");
  await withSystem(
    r.company_id,
    async (tx) => {
      const [d] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, r.doc_id)).for("update");
      const { tz, fin } = await ctxOf(tx);
      const isQuote = d.kind === "quote";
      if (isQuote ? d.status !== "sent" : d.kind !== "delivery" || d.status !== "issued") throw new FinanceError("this document can no longer be answered");
      if (isQuote && d.validUntil && d.validUntil < today(tz)) {
        await tx.update(s.finDoc).set({ status: "expired" }).where(eq(s.finDoc.id, d.id));
        throw new FinanceError("this quote has expired");
      }
      if (!v.accept) {
        if (!isQuote) throw new FinanceError("this document can no longer be answered");
        await tx.update(s.finDoc).set({ status: "rejected", rejectedAt: new Date(), rejectReason: v.reason?.trim().slice(0, 500) || null }).where(eq(s.finDoc.id, d.id));
        await emit(tx, "quote.rejected", { docId: d.id, contactId: d.contactId, workItemId: d.workItemId });
        return;
      }
      const rule = isQuote ? fin.quoteAcceptance : fin.deliveryConfirm;
      const sig = v.signature && rule !== "link" ? v.signature : null;
      if (sig && (!SIGNATURE.test(sig) || sig.length > 200_000)) throw new FinanceError("the signature could not be read; please sign again");
      if (rule === "signature" && !sig) throw new FinanceError("a signature is required");
      const name = v.name?.trim().slice(0, 120);
      if (!name) throw new FinanceError("write your name");
      await tx
        .update(s.finDoc)
        .set({ status: "accepted", acceptedAt: new Date(), acceptedBy: name, acceptedMethod: sig ? "signature" : "link", acceptedSignature: sig, ...(isQuote ? {} : { deliveredAt: new Date() }) })
        .where(eq(s.finDoc.id, d.id));
      await emit(tx, isQuote ? "quote.accepted" : "delivery.confirmed", { docId: d.id, contactId: d.contactId, workItemId: d.workItemId });
    },
    db,
  );
}

/* ---------------------------------------------------------------- delivery notes */

/** What each line of an invoice ordered and how much of it went out on delivery notes (not voided). */
async function deliveryState(tx: Tx, invoiceId: string) {
  const lines = await tx.select().from(s.finDocLine).where(eq(s.finDocLine.docId, invoiceId)).orderBy(asc(s.finDocLine.position));
  const done = (
    await tx.execute<{ source_line_id: string; qty: string }>(sql`
      select l.source_line_id, sum(l.qty)::text as qty from fin_doc_line l join fin_doc d on d.id = l.doc_id
      where d.kind = 'delivery' and d.source_doc_id = ${invoiceId} and d.status in ('issued', 'accepted') and l.source_line_id is not null
      group by l.source_line_id`)
  ).rows;
  const by = new Map(done.map((x) => [x.source_line_id, Number(x.qty)]));
  return lines.map((l) => ({ lineId: l.id, description: l.description, itemId: l.itemId, ordered: Number(l.qty), delivered: by.get(l.id) ?? 0 }));
}

export async function deliveryStatus(actor: Actor, invoiceId: string) {
  return withActor(actor, async (tx) => {
    const lines = await deliveryState(tx, invoiceId);
    const left = lines.reduce((n, l) => n + Math.max(0, l.ordered - l.delivered), 0);
    const out = lines.reduce((n, l) => n + l.delivered, 0);
    return { lines, state: out === 0 ? ("none" as const) : left > 0 ? ("partial" as const) : ("full" as const) };
  });
}

async function syncInvoiceDelivered(tx: Tx, invoiceId: string) {
  const lines = await deliveryState(tx, invoiceId);
  const full = lines.length > 0 && lines.every((l) => l.delivered >= l.ordered);
  await tx.update(s.finDoc).set({ deliveredAt: full ? new Date() : null, updatedAt: new Date() }).where(eq(s.finDoc.id, invoiceId));
}

/**
 * Issues a delivery note for an issued invoice: all of what is left, or part of it (partial
 * deliveries add up). It carries no money and posts nothing to the books.
 */
export async function createDelivery(actor: Actor, invoiceId: string, v: { lines: { lineId: string; qty: number }[]; date?: string; notes?: string; address?: string }) {
  return withActor(actor, async (tx) => {
    const [inv] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, invoiceId)).for("update");
    if (!inv || inv.kind !== "invoice") throw new FinanceError("a delivery note is made from an invoice");
    if (inv.status === "draft" || inv.status === "void") throw new FinanceError("only an issued invoice can be marked delivered");
    const state = await deliveryState(tx, invoiceId);
    const picked = v.lines.filter((l) => Number(l.qty) > 0);
    if (!picked.length) throw new FinanceError("choose what is delivered");
    for (const p of picked) {
      const l = state.find((x) => x.lineId === p.lineId);
      if (!l) throw new FinanceError("not found");
      if (Number(p.qty) > l.ordered - l.delivered + 1e-9) throw new FinanceError(`more than what is left to deliver of «${l.description}» (${l.ordered - l.delivered})`);
    }
    const { tz, fin } = await ctxOf(tx);
    const date = v.date || today(tz);
    const number = await nextNumber(tx, "delivery", fin.deliveryPrefix, date);
    const buyer = { ...inv.buyer, address: v.address?.trim() || inv.buyer.address || "" };
    const [d] = await tx
      .insert(s.finDoc)
      .values({ kind: "delivery", number, status: "issued", contactId: inv.contactId, workItemId: inv.workItemId, sourceDocId: inv.id, buyer, seller: inv.seller, issueDate: date, currency: inv.currency, notes: v.notes?.trim() || null, terms: fin.deliveryTerms || null, publicToken: randomBytes(18).toString("base64url"), createdBy: uid(actor) })
      .returning({ id: s.finDoc.id });
    await tx.insert(s.finDocLine).values(
      picked.map((p, i) => {
        const l = state.find((x) => x.lineId === p.lineId)!;
        return { docId: d.id, position: i, itemId: l.itemId, description: l.description, qty: String(Number(p.qty)), sourceLineId: l.lineId };
      }),
    );
    await syncInvoiceDelivered(tx, invoiceId);
    await log(tx, actor, d.id, "delivery.issued", { number, invoice: inv.number });
    return { id: d.id, number };
  });
}

/** Cancels a delivery note (nothing went out after all); what it covered can be delivered again. */
export async function voidDelivery(actor: Actor, id: string, reason: string) {
  if (!reason?.trim()) throw new FinanceError("give a reason");
  await withActor(actor, async (tx) => {
    const [d] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, id)).for("update");
    if (!d || d.kind !== "delivery") throw new FinanceError("not found");
    if (d.status === "void") throw new FinanceError("already voided");
    await tx.update(s.finDoc).set({ status: "void", voidedAt: new Date(), voidReason: reason.trim(), updatedAt: new Date() }).where(eq(s.finDoc.id, id));
    if (d.sourceDocId) await syncInvoiceDelivered(tx, d.sourceDocId);
    await log(tx, actor, id, "delivery.voided", { number: d.number, reason: reason.trim() });
  });
}

/** Staff record that the customer received a delivery (e.g. signed on paper). */
export async function confirmDeliveryByStaff(actor: Actor, id: string, receivedBy: string) {
  await withActor(actor, async (tx) => {
    const [d] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, id)).for("update");
    if (!d || d.kind !== "delivery" || d.status !== "issued") throw new FinanceError("this document can no longer be answered");
    await tx.update(s.finDoc).set({ status: "accepted", acceptedAt: new Date(), acceptedBy: receivedBy.trim().slice(0, 120) || "staff", acceptedMethod: "staff", deliveredAt: new Date() }).where(eq(s.finDoc.id, id));
    await emit(tx, "delivery.confirmed", { docId: d.id, contactId: d.contactId, workItemId: d.workItemId });
    await log(tx, actor, id, "delivery.confirmed", { number: d.number });
  });
}

/* ---------------------------------------------------------------- receipts */

async function readPayment(tx: Tx, id: string) {
  const [p] = await tx.select().from(s.finPayment).where(eq(s.finPayment.id, id));
  if (!p) throw new FinanceError("not found");
  const [doc] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, p.docId));
  const [acc] = await tx.select({ nameAr: s.finAccount.nameAr, nameEn: s.finAccount.nameEn }).from(s.finAccount).where(eq(s.finAccount.id, p.accountId));
  const [by] = p.createdBy ? await tx.select({ name: s.user.name }).from(s.user).where(eq(s.user.id, p.createdBy)) : [];
  return { payment: p, doc, account: acc, receivedBy: by?.name ?? null };
}

export async function getPayment(actor: Actor, id: string) {
  return withActor(actor, (tx) => readPayment(tx, id));
}

export const receiptLink = (base: string, token: string) => `${base.replace(/\/$/, "")}/r/${token}`;

/** The customer's page for a receipt knows only its link token. */
export async function receiptByToken(token: string, db: Db = getDb()) {
  if (!/^[\w-]{20,40}$/.test(token)) return null;
  const r = (await db.execute<{ company_id: string; payment_id: string }>(sql`select * from app.fin_payment_by_token(${token})`)).rows[0];
  if (!r) return null;
  return withSystem(r.company_id, async (tx) => ({ ...(await readPayment(tx, r.payment_id)), companyId: r.company_id, dateFormat: (await getCompanySettings(tx)).region.dateFormat, design: await getDesign(tx), note: (await getFinanceSettings(tx)).receiptNote }), db);
}

/** Sends a receipt's link to the customer on WhatsApp, like documents. */
export async function sendReceiptWhatsApp(actor: Actor, paymentId: string, base: string) {
  const { queueTextToContact } = await import("@/lib/automation/engine");
  return withActor(actor, async (tx) => {
    const { payment, doc } = await readPayment(tx, paymentId);
    if (payment.voidedAt) throw new FinanceError("already voided");
    if (!doc.contactId) throw new FinanceError("the customer was deleted");
    const words = (await getFinanceSettings(tx)).whatsappText.trim()
      .replace(/\{\{\s*contact\.name\s*\}\}/g, doc.buyer.name ?? "")
      .replace(/\{\{\s*document\.number\s*\}\}/g, payment.number ?? "");
    const link = receiptLink(base, payment.publicToken);
    return queueTextToContact(tx, actor.companyId, doc.contactId, words ? `${words}\n${link}` : link, new Date(), { origin: "finance", userId: uid(actor) });
  });
}

/** Worker step: quotes past their date become expired. */
export async function expireQuotes(companyId: string, db: Db = getDb()) {
  return withSystem(
    companyId,
    async (tx) => {
      const { tz } = await ctxOf(tx);
      const r = await tx.update(s.finDoc).set({ status: "expired" }).where(and(eq(s.finDoc.kind, "quote"), eq(s.finDoc.status, "sent"), sql`${s.finDoc.validUntil} < ${today(tz)}`)).returning({ id: s.finDoc.id, contactId: s.finDoc.contactId, workItemId: s.finDoc.workItemId });
      for (const d of r) await emit(tx, "quote.expired", { docId: d.id, contactId: d.contactId, workItemId: d.workItemId });
      return r.length;
    },
    db,
  );
}

/** Worker step: an unpaid invoice past its due date is marked once, and the event goes out. */
export async function markOverdue(companyId: string, db: Db = getDb()) {
  return withSystem(
    companyId,
    async (tx) => {
      const { tz } = await ctxOf(tx);
      const r = await tx
        .update(s.finDoc)
        .set({ overdueAt: new Date() })
        .where(and(eq(s.finDoc.kind, "invoice"), sql`${s.finDoc.status} IN ('issued', 'partially_paid')`, sql`${s.finDoc.overdueAt} IS NULL`, sql`${s.finDoc.dueDate} < ${today(tz)}`))
        .returning({ id: s.finDoc.id, contactId: s.finDoc.contactId, workItemId: s.finDoc.workItemId });
      for (const d of r) await emit(tx, "invoice.overdue", { docId: d.id, contactId: d.contactId, workItemId: d.workItemId });
      return r.length;
    },
    db,
  );
}


/* ---------------------------------------------------------------- sending */

export const docLink = (base: string, token: string) => `${base.replace(/\/$/, "")}/d/${token}`;

/** Sends the document's link to the customer on WhatsApp (queued, slow and in working hours like automations). */
export async function sendDocWhatsApp(actor: Actor, id: string, base: string, text?: string) {
  const { queueTextToContact } = await import("@/lib/automation/engine");
  return withActor(actor, async (tx) => {
    const [d] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, id));
    if (!d) throw new FinanceError("not found");
    if (d.status === "draft") throw new FinanceError("issue it first");
    if (!d.contactId) throw new FinanceError("the customer was deleted");
    // No built-in wording (owner, 2026-12-27): the company's own text from finance settings, or the link alone.
    const { getFinanceSettings } = await import("./settings");
    const words = (text?.trim() || (await getFinanceSettings(tx)).whatsappText.trim())
      .replace(/\{\{\s*contact\.name\s*\}\}/g, d.buyer.name ?? "")
      .replace(/\{\{\s*document\.number\s*\}\}/g, d.number ?? "");
    const link = docLink(base, d.publicToken);
    const body = words ? `${words}\n${link}` : link;
    const r = await queueTextToContact(tx, actor.companyId, d.contactId, body, new Date(), { origin: "finance", userId: uid(actor) });
    await tx.insert(s.finSent).values({ docId: id, kind: "document", channel: "whatsapp", sentTo: d.buyer.phone ?? "", body, sentBy: uid(actor) });
    if (!d.sentAt) await tx.update(s.finDoc).set({ sentAt: new Date() }).where(eq(s.finDoc.id, id));
    return r;
  });
}

/** Headline figures for the finance home. */
export async function financeOverview(actor: Actor) {
  return withActor(actor, async (tx) => {
    const { cur, tz } = await ctxOf(tx);
    const t = today(tz);
    const month = t.slice(0, 8) + "01";
    const [r] = (
      await tx.execute<{ invoiced: string; received: string; spent: string; open: string; overdue: string; overdue_n: number; quotes_open: number; quotes_value: string }>(sql`
        select
          (select coalesce(sum(total),0) from fin_doc where currency = ${cur} and kind='invoice' and status not in ('draft','void') and issue_date >= ${month})::text as invoiced,
          (select coalesce(sum(amount),0) from fin_payment where (select d.currency from fin_doc d where d.id = doc_id) = ${cur} and voided_at is null and date >= ${month})::text as received,
          (select coalesce(sum(total),0) from fin_expense where currency = ${cur} and voided_at is null and date >= ${month})::text as spent,
          (select coalesce(sum(total - paid_total),0) from fin_doc where currency = ${cur} and kind='invoice' and status in ('issued','partially_paid'))::text as open,
          (select coalesce(sum(total - paid_total),0) from fin_doc where currency = ${cur} and kind='invoice' and status in ('issued','partially_paid') and due_date < ${t})::text as overdue,
          (select count(*)::int from fin_doc where currency = ${cur} and kind='invoice' and status in ('issued','partially_paid') and due_date < ${t}) as overdue_n,
          (select count(*)::int from fin_doc where currency = ${cur} and kind='quote' and status='sent') as quotes_open,
          (select coalesce(sum(total),0) from fin_doc where currency = ${cur} and kind='quote' and status='sent')::text as quotes_value`)
    ).rows;
    const m = (v: string) => toMinor(v, cur);
    return { currency: cur, today: t, invoiced: m(r.invoiced), received: m(r.received), spent: m(r.spent), open: m(r.open), overdue: m(r.overdue), overdueCount: r.overdue_n, quotesOpen: r.quotes_open, quotesValue: m(r.quotes_value) };
  });
}

export async function listPayments(actor: Actor, f: { from?: string; to?: string } = {}) {
  return withActor(actor, (tx) =>
    tx
      .select({ p: s.finPayment, number: s.finDoc.number, currency: s.finDoc.currency, buyer: s.finDoc.buyer, account: s.finAccount.nameAr, accountEn: s.finAccount.nameEn })
      .from(s.finPayment)
      .innerJoin(s.finDoc, eq(s.finDoc.id, s.finPayment.docId))
      .innerJoin(s.finAccount, eq(s.finAccount.id, s.finPayment.accountId))
      .where(and(f.from ? sql`${s.finPayment.date} >= ${f.from}` : undefined, f.to ? sql`${s.finPayment.date} <= ${f.to}` : undefined))
      .orderBy(desc(s.finPayment.date), desc(s.finPayment.createdAt))
      .limit(500),
  );
}
