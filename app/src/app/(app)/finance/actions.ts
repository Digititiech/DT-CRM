"use server";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { actorOf, getSessionUser } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin/guard";
import { can } from "@/lib/permissions/features";
import { assertExtra, assertFeature } from "@/lib/guard";
import { finErr } from "@/lib/finance/errors";
import * as fin from "@/lib/finance/service";
import { askDiscount, decideDiscount } from "@/lib/finance/discount";
import { sendDoc, sendDraft } from "@/lib/finance/sending";
import { getDates } from "@/lib/dates-server";
import { saveFinanceSettings } from "@/lib/finance/settings";
import { searchCustomers } from "@/lib/inbox/service";
import { baseUrl } from "@/lib/mail/password-links";
import { withActor } from "@/db/client";
import { COUNTRY } from "@/lib/settings/country";
import type { SetupValues } from "./setup/setup-form";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const fail = async (e: unknown): Promise<{ ok: false; error: string }> => ({ ok: false, error: finErr(e instanceof Error ? e.message : "error", await getLocale()) });
const write = async () => actorOf(await assertFeature("finance", "write"));
const done = (...paths: string[]) => {
  revalidatePath("/finance", "layout");
  for (const p of paths) revalidatePath(p);
};

export async function findCustomersAction(q: string) {
  const a = actorOf(await assertFeature("finance", "write"));
  return (await searchCustomers(a, q, 8)).map((c) => ({ id: c.id, name: c.name, phone: c.phone }));
}

export async function saveDocAction(v: fin.DraftInput, issue: boolean, askApproval = false): Promise<Result<{ id: string }>> {
  try {
    const a = await write();
    const id = await fin.saveDraft(a, v);
    if (issue) await fin.issueDoc(a, id);
    else if (askApproval) await askDiscount(a, id, v.discountReason ?? "");
    done();
    return { ok: true, data: { id } };
  } catch (e) {
    return fail(e);
  }
}

/** A draft's discount above the employee's cap: ask a manager, and the manager's answer. */
export async function askDiscountAction(id: string, reason: string): Promise<Result> {
  try {
    await askDiscount(await write(), id, reason);
    done(`/finance/docs/${id}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function decideDiscountAction(id: string, v: { ok: boolean; pct: number; note?: string }): Promise<Result> {
  try {
    await decideDiscount(await write(), id, v);
    done(`/finance/docs/${id}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function issueAction(id: string): Promise<Result> {
  try {
    await fin.issueDoc(await write(), id);
    done(`/finance/docs/${id}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteDraftAction(id: string): Promise<Result> {
  try {
    await fin.deleteDraft(await write(), id);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function quoteOutcomeAction(id: string, outcome: "accepted" | "rejected", reason?: string): Promise<Result> {
  try {
    await fin.setQuoteOutcome(await write(), id, outcome, reason);
    done(`/finance/docs/${id}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function toInvoiceAction(quoteId: string): Promise<Result<{ id: string }>> {
  try {
    const id = await fin.quoteToInvoice(await write(), quoteId);
    done();
    return { ok: true, data: { id } };
  } catch (e) {
    return fail(e);
  }
}

export async function deliveryAction(id: string, note: string): Promise<Result> {
  try {
    await fin.recordDelivery(await write(), id, note);
    done(`/finance/docs/${id}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function paymentAction(docId: string, f: FormData): Promise<Result> {
  try {
    const g = (k: string) => String(f.get(k) ?? "");
    await fin.addPayment(await write(), { docId, amount: g("amount"), date: g("date"), method: g("method"), reference: g("reference"), accountId: g("accountId") || undefined, note: g("note") });
    done(`/finance/docs/${docId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function voidPaymentAction(paymentId: string, docId: string, reason: string): Promise<Result> {
  try {
    await fin.voidPayment(actorOf(await assertExtra("finance", "void")), paymentId, reason);
    done(`/finance/docs/${docId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function creditNoteAction(id: string, reason: string): Promise<Result<{ id: string }>> {
  try {
    const cn = await fin.creditNote(actorOf(await assertExtra("finance", "void")), id, reason);
    done(`/finance/docs/${id}`);
    return { ok: true, data: { id: cn.id } };
  } catch (e) {
    return fail(e);
  }
}

/** What the send panel shows first. */
export async function sendDraftAction(id: string) {
  return sendDraft(await write(), id);
}

/** Sends a document or a reminder after the person confirmed its exact words. */
export async function sendDocAction(id: string, v: Parameters<typeof sendDoc>[2]): Promise<Result<{ at: string | null }>> {
  try {
    const r = await sendDoc(await write(), id, v, baseUrl());
    done(`/finance/docs/${id}`);
    return { ok: true, data: { at: r.at ? (await getDates()).at(r.at) : null } };
  } catch (e) {
    return fail(e);
  }
}

export async function expenseAction(f: FormData): Promise<Result> {
  try {
    const a = actorOf(await assertExtra("finance", "expenses"));
    const g = (k: string) => String(f.get(k) ?? "");
    const file = f.get("file");
    let attachment: { path: string; mime: string; name: string } | null = null;
    if (file instanceof File && file.size > 0) {
      if (file.size > 10 * 1024 * 1024) throw new Error("the file is larger than 10 MB");
      if (!/^(image\/(png|jpeg|webp)|application\/pdf)$/.test(file.type)) throw new Error("only PDF, PNG, JPG or WEBP");
      const { saveFile } = await import("@/lib/files/store");
      attachment = { path: await saveFile(Buffer.from(await file.arrayBuffer()), file.type, file.name), mime: file.type, name: file.name.slice(0, 200) };
    }
    await fin.addExpense(a, { docId: g("docId") || null, date: g("date"), accountId: g("accountId"), paidFromAccountId: g("paidFromAccountId"), net: g("net"), tax: g("tax"), supplierName: g("supplierName"), supplierTrn: g("supplierTrn"), reference: g("reference"), note: g("note"), attachment });
    done("/finance/expenses", ...(g("docId") ? [`/finance/docs/${g("docId")}`] : []));
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function voidExpenseAction(id: string, reason: string): Promise<Result> {
  try {
    await fin.voidExpense(actorOf(await assertExtra("finance", "void")), id, reason);
    done("/finance/expenses");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function itemAction(id: string | null, f: FormData): Promise<Result> {
  try {
    const g = (k: string) => String(f.get(k) ?? "");
    await fin.saveItem(await write(), { id: id ?? undefined, name: g("name"), description: g("description"), unit: g("unit"), price: g("price") || "0", taxRate: g("taxRate") || "0", active: f.get("active") !== null || !id });
    done("/finance/items");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/* settings (company admins) */
async function admin() {
  const u = await assertFeature("finance", "write");
  if (u.role !== "admin") throw new Error("forbidden");
  return actorOf(u);
}

/**
 * Saves the finance settings sent by one settings tab. Only the fields the tab holds change; the
 * rest keep their saved values (each tab has its own form and save button).
 */
export async function financeSettingsAction(f: FormData): Promise<Result> {
  try {
    const a = await admin();
    const { getFinanceSettings } = await import("@/lib/finance/settings");
    await withActor(a, async (tx) => {
      const cur = await getFinanceSettings(tx);
      const has = (k: string) => f.has(k);
      const g = (k: string, d: string) => (has(k) ? String(f.get(k) ?? "") : d);
      const n = (k: string, d: number) => (has(k) ? Number(f.get(k) || 0) : d);
      // Unanswered stays unanswered: saving the tab never decides it for the company.
      const vat = f.get("vatStatus") === "registered" ? "registered" : f.get("vatStatus") === "not_registered" ? "not_registered" : null;
      await saveFinanceSettings(tx, {
        ...cur,
        vatRegistered: vat ? vat === "registered" : cur.vatRegistered,
        vatStatus: vat ?? cur.vatStatus,
        trn: g("trn", cur.trn),
        defaultTaxRate: n("defaultTaxRate", cur.defaultTaxRate),
        quotePrefix: g("quotePrefix", cur.quotePrefix),
        invoicePrefix: g("invoicePrefix", cur.invoicePrefix),
        creditPrefix: g("creditPrefix", cur.creditPrefix),
        deliveryPrefix: g("deliveryPrefix", cur.deliveryPrefix) || "DN",
        receiptPrefix: g("receiptPrefix", cur.receiptPrefix) || "RC",
        paymentTermsDays: n("paymentTermsDays", cur.paymentTermsDays),
        quoteValidDays: n("quoteValidDays", cur.quoteValidDays) || 1,
        notes: g("notes", cur.notes),
        terms: g("terms", cur.terms),
        bankDetails: g("bankDetails", cur.bankDetails),
        whatsappText: g("whatsappText", cur.whatsappText),
        deliveryTerms: g("deliveryTerms", cur.deliveryTerms),
        receiptNote: g("receiptNote", cur.receiptNote),
        reminderText: g("reminderText", cur.reminderText),
        discountCap: has("discountCap") ? (String(f.get("discountCap")).trim() === "" ? null : Number(f.get("discountCap"))) : cur.discountCap,
        quoteAcceptance: (g("quoteAcceptance", cur.quoteAcceptance) || "any") as typeof cur.quoteAcceptance,
        deliveryConfirm: (g("deliveryConfirm", cur.deliveryConfirm) || "any") as typeof cur.deliveryConfirm,
      });
    });
    revalidatePath("/settings/finance");
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** The one-page setup before the first document: company name and country, VAT, numbering. */
export async function financeSetupAction(v: SetupValues): Promise<Result> {
  try {
    const u = await getSessionUser();
    // A company whose package has no finance still says its country and name in the guided setup.
    const withFinance = !!u && can(u, u.companyFeatures, "finance", "write");
    const a = withFinance ? await admin() : actorOf(await requireAdmin("company"));
    const { getFinanceSettings } = await import("@/lib/finance/settings");
    const { getCompanySettings, saveSection } = await import("@/lib/settings/company");
    const cs = await withActor(a, (tx) => getCompanySettings(tx));
    const names = { legalNameAr: String(v.legalNameAr ?? "").trim(), legalNameEn: String(v.legalNameEn ?? "").trim() };
    const renamed = names.legalNameAr !== cs.company.legalNameAr || names.legalNameEn !== cs.company.legalNameEn;
    const moved = v.country !== cs.region.country;
    if (renamed || moved) await assertFeature("company", "write");
    if (moved) await saveSection(a, "region", { ...cs.region, country: v.country, ...(v.country === "OTHER" ? {} : { currency: COUNTRY[v.country]?.currency, timeZone: COUNTRY[v.country]?.timeZone }) });
    if (renamed) await saveSection(a, "company", { ...cs.company, ...names });
    if (withFinance) await withActor(a, async (tx) => {
      const cur = await getFinanceSettings(tx);
      const on = v.vatStatus === "registered";
      await saveFinanceSettings(tx, { ...cur, vatRegistered: on, vatStatus: on ? "registered" : "not_registered", trn: on ? String(v.trn ?? "") : cur.trn, defaultTaxRate: on ? Number(v.rate) : cur.defaultTaxRate, quotePrefix: v.quotePrefix, invoicePrefix: v.invoicePrefix, creditPrefix: v.creditPrefix, discountCap: Number.isFinite(Number(v.discountCap)) ? Number(v.discountCap) : 0 });
    });
    revalidatePath("/settings", "layout");
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function addAccountAction(f: FormData): Promise<Result> {
  try {
    const type = String(f.get("type"));
    if (type !== "expense" && type !== "bank" && type !== "cash") throw new Error("bad type");
    await fin.addAccount(await admin(), { nameAr: String(f.get("name") ?? ""), type });
    revalidatePath("/settings/finance");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/* ---------- delivery notes, receipts, document design ---------- */

export async function createDeliveryAction(invoiceId: string, v: { lines: { lineId: string; qty: number }[]; date?: string; notes?: string; address?: string }): Promise<Result<{ id: string }>> {
  try {
    const r = await fin.createDelivery(await write(), invoiceId, v);
    done(`/finance/docs/${invoiceId}`, "/finance/deliveries");
    return { ok: true, data: { id: r.id } };
  } catch (e) {
    return fail(e);
  }
}

export async function voidDeliveryAction(id: string, reason: string): Promise<Result> {
  try {
    await fin.voidDelivery(actorOf(await assertExtra("finance", "void")), id, reason);
    done(`/finance/docs/${id}`, "/finance/deliveries");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function confirmDeliveryAction(id: string, receivedBy: string): Promise<Result> {
  try {
    await fin.confirmDeliveryByStaff(await write(), id, receivedBy);
    done(`/finance/docs/${id}`, "/finance/deliveries");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function sendReceiptAction(paymentId: string): Promise<Result> {
  try {
    await fin.sendReceiptWhatsApp(await write(), paymentId, baseUrl());
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveDesignAction(v: unknown): Promise<Result> {
  try {
    await fin.saveDesignFor(await admin(), v);
    revalidatePath("/settings/finance");
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** Uploads the company stamp/signature picture printed on documents (PNG with a clear background works best). */
export async function uploadStampAction(f: FormData): Promise<Result<{ path: string }>> {
  try {
    const a = await admin();
    const file = f.get("stamp");
    if (!(file instanceof File) || !file.size) throw new Error("choose an image");
    if (!IMAGE_TYPES.includes(file.type)) throw new Error("PNG, JPG or WEBP only");
    if (file.size > 2 * 1024 * 1024) throw new Error("up to 2 MB");
    const { saveFile } = await import("@/lib/files/store");
    const path = await saveFile(Buffer.from(await file.arrayBuffer()), file.type, file.name);
    const { design } = await fin.designFor(a);
    await fin.saveDesignFor(a, design, { set: path });
    revalidatePath("/settings/finance");
    return { ok: true, data: { path } };
  } catch (e) {
    return fail(e);
  }
}

export async function removeStampAction(): Promise<Result> {
  try {
    const a = await admin();
    const { design } = await fin.designFor(a);
    await fin.saveDesignFor(a, design, { set: "" });
    revalidatePath("/settings/finance");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function linkExpenseAction(expenseId: string, docId: string | null): Promise<Result> {
  try {
    await fin.linkExpense(actorOf(await assertExtra("finance", "expenses")), expenseId, docId);
    done("/finance/expenses", ...(docId ? [`/finance/docs/${docId}`] : []));
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
