import { and, desc, eq } from "drizzle-orm";
import { withActor, type Actor, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { writeDay } from "@/lib/dates";
import { getCompanySettings } from "@/lib/settings/company";
import { FinanceError } from "./errors-class";
import { formatMoney, fromMinor, toMinor } from "./money";
import { getFinanceSettings } from "./settings";

/**
 * Sending a document or a payment reminder by hand, from the document's own page (order of 2027-01-02, item 7).
 * The person sees the exact words and the address first and sends on purpose; what went out is kept in fin_sent.
 * The program writes no words of its own (owner, 2026-12-27): the text is the company's, or the sender's.
 */
export type SendKind = "document" | "reminder";
export type SendChannel = "whatsapp" | "email";
type Doc = typeof s.finDoc.$inferSelect;

const isOpenInvoice = (d: Doc) => d.kind === "invoice" && (d.status === "issued" || d.status === "partially_paid");

async function fill(tx: Tx, text: string, d: Doc) {
  const cs = await getCompanySettings(tx);
  const cur = d.currency;
  const v: Record<string, string> = {
    "contact.name": d.buyer.name ?? "",
    // A left-to-right mark keeps INV-2027-0001 and dates in order inside an Arabic sentence.
    "document.number": d.number ? `\u200e${d.number}\u200e` : "",
    "document.total": formatMoney(toMinor(d.total, cur), cur),
    "document.balance": formatMoney(toMinor(d.total, cur) - toMinor(d.paidTotal, cur), cur),
    "document.due_date": d.dueDate ? `\u200e${writeDay(d.dueDate, cs.region.dateFormat)}\u200e` : "",
    "company.name": cs.company.legalNameAr || cs.company.legalNameEn,
  };
  return text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (all, k: string) => v[k] ?? all).trim();
}

/** What the send panel starts with: the company's own text filled in, and where it can go. */
export async function sendDraft(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const [d] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, id));
    if (!d) throw new FinanceError("not found");
    const fin = await getFinanceSettings(tx);
    const [c] = d.contactId ? await tx.select({ phone: s.contact.phone, email: s.contact.email, dnd: s.contact.dnd }).from(s.contact).where(eq(s.contact.id, d.contactId)) : [];
    const dialable = !!c && /^\d+$/.test(c.phone);
    return {
      document: await fill(tx, fin.whatsappText, d),
      reminder: await fill(tx, fin.reminderText, d),
      phone: dialable ? c.phone : null,
      email: c?.email || d.buyer.email || "",
      dnd: !!c?.dnd,
      canRemind: isOpenInvoice(d),
    };
  });
}

export async function sentLog(actor: Actor, docId: string) {
  return withActor(actor, (tx) => tx.select().from(s.finSent).where(eq(s.finSent.docId, docId)).orderBy(desc(s.finSent.createdAt)).limit(50));
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function sendDoc(actor: Actor, id: string, v: { kind: SendKind; channel: SendChannel; text: string; email?: string; approved: boolean }, base: string) {
  if (!v.approved) throw new FinanceError("read the message and confirm it first");
  if (v.channel !== "whatsapp" && v.channel !== "email") throw new FinanceError("choose WhatsApp or email");
  const words = v.text.trim().slice(0, 3000);
  const prepared = await withActor(actor, async (tx) => {
    const [d] = await tx.select().from(s.finDoc).where(eq(s.finDoc.id, id));
    if (!d) throw new FinanceError("not found");
    if (d.status === "draft") throw new FinanceError("issue it first");
    if (!d.contactId) throw new FinanceError("the customer was deleted");
    if (v.kind === "reminder") {
      if (!isOpenInvoice(d)) throw new FinanceError("a reminder is for an unpaid invoice");
      if (!words) throw new FinanceError("write the reminder");
    }
    const [c] = await tx.select({ phone: s.contact.phone, dnd: s.contact.dnd }).from(s.contact).where(eq(s.contact.id, d.contactId));
    if (!c) throw new FinanceError("customer not found");
    if (c.dnd && (v.kind === "reminder" || v.channel === "whatsapp")) throw new FinanceError("the customer asked not to be contacted");
    const [me] = actor.kind === "user" ? await tx.select({ name: s.user.name }).from(s.user).where(eq(s.user.id, actor.userId)) : [];
    const cs = await getCompanySettings(tx);
    const [co] = await tx.select({ name: s.company.name }).from(s.company).where(eq(s.company.id, actor.companyId));
    return { d, contact: c, me: me?.name ?? null, company: cs.company.legalNameAr || cs.company.legalNameEn || co?.name || "" };
  });
  const { d } = prepared;
  const link = `${base.replace(/\/$/, "")}/d/${d.publicToken}`;
  const body = words ? `${words}\n${link}` : link;
  const to = v.channel === "email" ? (v.email ?? "").trim().toLowerCase() : prepared.contact.phone;
  const note = async (tx: Tx) => {
    await tx.insert(s.finSent).values({ docId: id, kind: v.kind, channel: v.channel, sentTo: to, body, sentBy: actor.kind === "user" ? actor.userId : null, sentByName: prepared.me });
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "finance", entityId: id, action: v.kind === "reminder" ? "reminder.sent" : "document.sent", data: { number: d.number, channel: v.channel, to } });
    if (!d.sentAt) await tx.update(s.finDoc).set({ sentAt: new Date() }).where(eq(s.finDoc.id, id));
  };
  if (v.channel === "whatsapp") {
    const { queueTextToContact } = await import("@/lib/automation/engine");
    // In one step: the message is waiting to go out exactly when the log says so.
    return withActor(actor, async (tx) => {
      const r = await queueTextToContact(tx, actor.companyId, d.contactId!, body, new Date(), { origin: "finance", userId: actor.kind === "user" ? actor.userId : null });
      await note(tx);
      return { at: r.scheduledAt as Date | null };
    });
  }
  if (!EMAIL.test(to)) throw new FinanceError("the customer's email is not right");
  const { sendMail } = await import("@/lib/mail/mailer");
  const { documentEmail } = await import("@/lib/mail/templates");
  const kind = { quote: "عرض سعر", invoice: d.taxInvoice ? "فاتورة ضريبية" : "فاتورة", credit_note: "إشعار دائن", delivery: "سند تسليم" }[d.kind] ?? "مستند";
  const m = documentEmail({ company: prepared.company, title: `${kind} ${d.number}`, text: words, url: link });
  const r = await sendMail({ to, kind: `finance_${v.kind}`, companyId: actor.companyId, ...m }).catch(() => "failed" as const);
  if (r !== "sent") throw new FinanceError("the email could not be sent; check the mail settings");
  await withActor(actor, note);
  return { at: null as Date | null };
}

/* ------------------------------------------------------------ customer statement */

export type StatementRow = { date: string; kind: "invoice" | "credit_note" | "payment"; number: string; ref: string | null; href: string; debit: number; credit: number; balance: number };

/**
 * What the customer owes, entry by entry: invoices add, payments and credit notes take away. One currency at a time.
 * Only documents the person may see are in it (the database decides), and drafts never are.
 */
export async function customerStatement(actor: Actor, contactId: string, f: { from: string; to: string; currency?: string }) {
  return withActor(actor, async (tx) => {
    const [c] = await tx.select({ id: s.contact.id, name: s.contact.name, phone: s.contact.phone, email: s.contact.email }).from(s.contact).where(eq(s.contact.id, contactId));
    if (!c) return null;
    const docs = (await tx.select().from(s.finDoc).where(eq(s.finDoc.contactId, contactId))).filter((d) => (d.kind === "invoice" || d.kind === "credit_note") && d.status !== "draft" && d.issueDate);
    const pays = await tx.select({ p: s.finPayment, number: s.finDoc.number, cur: s.finDoc.currency }).from(s.finPayment).innerJoin(s.finDoc, eq(s.finDoc.id, s.finPayment.docId)).where(and(eq(s.finDoc.contactId, contactId)));
    const cs = await getCompanySettings(tx);
    const used = [...new Set([...docs.map((d) => d.currency)])].sort();
    const cur = f.currency && used.includes(f.currency) ? f.currency : used.includes(cs.region.currency) || !used.length ? cs.region.currency : used[0];
    const all: Omit<StatementRow, "balance">[] = [
      ...docs.filter((d) => d.currency === cur).map((d) => ({ date: d.issueDate!, kind: d.kind as "invoice" | "credit_note", number: d.number ?? "", ref: null, href: `/finance/docs/${d.id}`, debit: d.kind === "invoice" ? toMinor(d.total, cur) : 0, credit: d.kind === "credit_note" ? toMinor(d.total, cur) : 0 })),
      ...pays.filter((x) => x.cur === cur && !x.p.voidedAt).map(({ p, number }) => ({ date: p.date, kind: "payment" as const, number: p.number ?? "", ref: number, href: `/finance/payments/${p.id}`, debit: 0, credit: toMinor(p.amount, cur) })),
    ].sort((a, b) => a.date.localeCompare(b.date) || b.debit - a.debit || a.number.localeCompare(b.number));
    const opening = all.filter((x) => x.date < f.from).reduce((n, x) => n + x.debit - x.credit, 0);
    let run = opening;
    const rows: StatementRow[] = all.filter((x) => x.date >= f.from && x.date <= f.to).map((x) => ({ ...x, balance: (run += x.debit - x.credit) }));
    const sum = (k: "debit" | "credit") => rows.reduce((n, r) => n + r[k], 0);
    const fin = await getFinanceSettings(tx);
    const [co] = await tx.select({ name: s.company.name }).from(s.company).where(eq(s.company.id, actor.companyId));
    const seller = { name: cs.company.legalNameAr || cs.company.legalNameEn || co?.name || "", nameEn: cs.company.legalNameEn || "", trn: fin.vatRegistered ? fin.trn : "", address: cs.company.address || "", phone: cs.company.phone || "", email: cs.company.email || "", logo: cs.company.logo || "" };
    return { contact: c, currency: cur, currencies: used, opening, rows, debit: sum("debit"), credit: sum("credit"), closing: run, seller, plain: (n: number) => fromMinor(n, cur) };
  });
}
