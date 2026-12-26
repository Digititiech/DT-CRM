import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO, OTHER_CO } from "./helpers";
import { calcTotals, toMinor, fromMinor, formatMoney } from "../src/lib/finance/money";
import { saveDraft, issueDoc, addPayment, voidPayment, creditNote, addExpense, quoteToInvoice, listAccounts, docByToken, respondByToken, deleteDraft, getDoc, listDocs } from "../src/lib/finance/service";
import { saveFinanceSettings } from "../src/lib/finance/settings";
import { financeReport } from "../src/lib/finance/reports";
import { withActor } from "../src/db/client";

const app = appDb();
const owner = ownerDb();
const q = async (sql: string, p: unknown[] = []) => (await owner.pool.query(sql, p)).rows;
const adm = (companyId = CO) => ({ kind: "user" as const, userId: "adm1", role: "admin" as const, companyId });
let contactId: string;

async function balanced(companyId = CO) {
  const [r] = await q(`SELECT coalesce(sum(debit),0)::text d, coalesce(sum(credit),0)::text c FROM fin_journal_line WHERE company_id=$1`, [companyId]);
  return r.d === r.c;
}
async function balanceOf(kind: string) {
  const [r] = await q(`SELECT coalesce(sum(l.debit - l.credit),0)::numeric(16,3)::text b FROM fin_journal_line l JOIN fin_account a ON a.id=l.account_id WHERE a.company_id=$1 AND a.kind=$2`, [CO, kind]);
  return r.b;
}

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await q(`INSERT INTO "user" (id, name, email, role, company_id, email_verified) VALUES ('adm1','Admin','adm@co.test','admin',$1,true) ON CONFLICT DO NOTHING`, [CO]);
  [{ id: contactId }] = await q(`INSERT INTO contact (company_id, phone, name) VALUES ($1,'971500000001','عميل تجريبي') RETURNING id`, [CO]);
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("money", () => {
  it("minor units per currency, no float drift", () => {
    expect(toMinor("12.345", "AED")).toBe(1235);
    expect(toMinor("12.345", "OMR")).toBe(12345);
    expect(toMinor("١٠٠", "AED")).toBe(10000);
    expect(fromMinor(1234567, "OMR")).toBe("1234.567");
    expect(fromMinor(-5, "AED")).toBe("-0.05");
    const t = calcTotals([{ qty: 3, unitPrice: "0.10", taxRate: 5 }, { qty: "2", unitPrice: "100", discountPct: 10, taxRate: 5 }], "AED", true);
    expect(t).toMatchObject({ subtotal: 20030, discount: 2000, net: 18030, tax: 902, total: 18932 });
    expect(calcTotals([{ qty: 1, unitPrice: "100", taxRate: 5 }], "AED", false).tax).toBe(0);
    expect(() => calcTotals([{ qty: 0, unitPrice: "1" }], "AED", false)).toThrow();
    expect(formatMoney(150050, "AED")).toBe("1,500.50 د.إ");
  });
});

describe("bookkeeping", () => {
  it("quote → invoice → payments → paid, every entry balanced, numbers gapless", async () => {
    await withActor(adm(), (tx) => saveFinanceSettings(tx, { vatRegistered: true, trn: "100123456700003", defaultTaxRate: 5, quotePrefix: "QT", invoicePrefix: "INV", creditPrefix: "CN", paymentTermsDays: 7, quoteValidDays: 14, notes: "", terms: "", bankDetails: "" }));
    const qid = await saveDraft(adm(), { kind: "quote", contactId, lines: [{ description: "خدمة", qty: 1, unitPrice: "1000", taxRate: 5 }] });
    expect(await issueDoc(adm(), qid)).toMatch(/^QT-\d{4}-0001$/);
    // public link: customer sees it and accepts; event for automations
    const { doc } = await getDoc(adm(), qid);
    const seen = await docByToken(doc.publicToken, app.db);
    expect(seen?.doc.total).toBe("1050.000");
    await respondByToken(doc.publicToken, { accept: true, name: "Ali" }, app.db);
    expect((await q(`SELECT count(*)::int n FROM automation_job WHERE event='quote.accepted'`))[0].n).toBe(1);
    await expect(respondByToken(doc.publicToken, { accept: false }, app.db)).rejects.toThrow();

    const inv = await quoteToInvoice(adm(), qid);
    expect(await quoteToInvoice(adm(), qid)).toBe(inv); // only once
    expect(await issueDoc(adm(), inv)).toMatch(/^INV-\d{4}-0001$/);
    await expect(issueDoc(adm(), inv)).rejects.toThrow();
    await expect(saveDraft(adm(), { id: inv, kind: "invoice", contactId, lines: [{ description: "x", qty: 1, unitPrice: "1" }] })).rejects.toThrow(/drafts/);
    await expect(deleteDraft(adm(), inv)).rejects.toThrow();
    expect(await balanceOf("receivable")).toBe("1050.000");
    expect(await balanceOf("vat_out")).toBe("-50.000");

    await expect(addPayment(adm(), { docId: inv, amount: "2000", method: "cash" })).rejects.toThrow(/more than/);
    const p1 = await addPayment(adm(), { docId: inv, amount: "500", method: "cash" });
    expect(p1.status).toBe("partially_paid");
    expect((await addPayment(adm(), { docId: inv, amount: "550", method: "bank_transfer" })).status).toBe("paid");
    expect((await q(`SELECT count(*)::int n FROM automation_job WHERE event='invoice.paid'`))[0].n).toBe(1);
    expect(await balanceOf("receivable")).toBe("0.000");
    expect(await voidPayment(adm(), p1.id, "خطأ")).toBe("partially_paid");
    expect(await balanceOf("receivable")).toBe("500.000");
    expect(await balanced()).toBe(true);

    // second invoice gets the next number; credit note cancels an unpaid one
    const inv2 = await saveDraft(adm(), { kind: "invoice", contactId, lines: [{ description: "y", qty: 2, unitPrice: "50", taxRate: 5 }] });
    expect(await issueDoc(adm(), inv2)).toMatch(/-0002$/);
    await expect(creditNote(adm(), inv, "x")).rejects.toThrow(/payments/);
    const cn = await creditNote(adm(), inv2, "إلغاء");
    expect(cn.number).toMatch(/^CN-\d{4}-0001$/);
    expect((await getDoc(adm(), inv2)).doc.status).toBe("void");
    expect(await balanced()).toBe(true);
    expect((await listDocs(adm(), { kind: "invoice", status: "open" })).map((d) => d.id)).toEqual([inv]);
  });

  it("expenses with VAT input, P&L and VAT report, OMR 3 decimals", async () => {
    await q(`INSERT INTO setting (company_id, key, value) VALUES ($1,'settings.region','{"currency":"OMR"}')`, [CO]);
    await withActor(adm(), (tx) => saveFinanceSettings(tx, { vatRegistered: true, trn: "OM1234567890", defaultTaxRate: 5, quotePrefix: "QT", invoicePrefix: "INV", creditPrefix: "CN", paymentTermsDays: 7, quoteValidDays: 14, notes: "", terms: "", bankDetails: "" }));
    const acc = await listAccounts(adm());
    const rent = acc.find((a) => a.code === "6000")!;
    const bank = acc.find((a) => a.kind === "bank")!;
    await expect(addExpense(adm(), { accountId: bank.id, paidFromAccountId: bank.id, net: "10" })).rejects.toThrow(/category/);
    await addExpense(adm(), { accountId: rent.id, paidFromAccountId: bank.id, net: "100.125", tax: "5.006", supplierName: "المالك" });
    const inv = await saveDraft(adm(), { kind: "invoice", contactId, lines: [{ description: "z", qty: 1, unitPrice: "200.500", taxRate: 5 }] });
    await issueDoc(adm(), inv);
    expect(await balanced()).toBe(true);
    const r = await financeReport(adm(), { from: "2000-01-01", to: "2100-01-01" });
    expect(r.currency).toBe("OMR");
    expect(r.pl).toMatchObject({ income: 200500, expenses: 100125, net: 100375 });
    expect(r.vat).toMatchObject({ output: 10025, input: 5006, due: 5019 });
    expect(r.receivables.total).toBe(210525);
  });

  it("companies never see each other's books", async () => {
    const inv = await saveDraft(adm(), { kind: "invoice", contactId, lines: [{ description: "a", qty: 1, unitPrice: "10" }] });
    await issueDoc(adm(), inv);
    expect(await listDocs(adm(OTHER_CO), { kind: "invoice" })).toHaveLength(0);
    await expect(getDoc(adm(OTHER_CO), inv)).rejects.toThrow();
    await expect(addPayment(adm(OTHER_CO), { docId: inv, amount: "1", method: "cash" })).rejects.toThrow();
  });
});
