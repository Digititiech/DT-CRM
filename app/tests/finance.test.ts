import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO, OTHER_CO } from "./helpers";
import { calcTotals, toMinor, fromMinor, formatMoney } from "../src/lib/finance/money";
import { jobProfit, linkExpense, createDelivery, deliveryStatus, voidDelivery, receiptByToken, saveDesignFor, designFor } from "../src/lib/finance/service";
import { saveDraft, issueDoc, addPayment, voidPayment, creditNote, addExpense, voidExpense, quoteToInvoice, listAccounts, docByToken, respondByToken, deleteDraft, getDoc, listDocs } from "../src/lib/finance/service";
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
  for (const c of [CO, OTHER_CO]) await q(`INSERT INTO setting (company_id, key, value) VALUES ($1,'settings.company','{"legalNameAr":"شركة الاختبار"}'), ($1,'settings.finance','{"vatStatus":"not_registered"}')`, [c]);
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
    expect(formatMoney(150050, "AED")).toBe("1,500.50\u00a0د.إ");
    expect(formatMoney(-0, "OMR")).toBe("0.000\u00a0ر.ع");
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

  it("nothing is issued before the setup is complete; the tax number follows the country; not registered is a choice", async () => {
    await q(`DELETE FROM setting WHERE company_id=$1`, [CO]);
    await q(`INSERT INTO setting (company_id, key, value) VALUES ($1,'settings.region','{"country":"OM","currency":"OMR"}')`, [CO]);
    const draft = () => saveDraft(adm(), { kind: "quote", contactId, lines: [{ description: "خدمة", qty: 1, unitPrice: "10.500" }] });
    const d = await draft();
    await expect(issueDoc(adm(), d)).rejects.toThrow(/setup first: legal_name, vat_status/);
    expect((await getDoc(adm(), d)).doc.number).toBeNull();
    await q(`INSERT INTO setting (company_id, key, value) VALUES ($1,'settings.company','{"legalNameAr":"شركة مسقط"}')`, [CO]);
    const fin = { vatRegistered: true, trn: "100123456700003", defaultTaxRate: 5, quotePrefix: "QT", invoicePrefix: "INV", creditPrefix: "CN", paymentTermsDays: 7, quoteValidDays: 14, notes: "", terms: "", bankDetails: "" };
    await expect(withActor(adm(), (tx) => saveFinanceSettings(tx, fin))).rejects.toThrow(/tax number \[OM\]/); // a UAE number in Oman
    await withActor(adm(), (tx) => saveFinanceSettings(tx, { ...fin, trn: "om 1100012345" }));
    await expect(issueDoc(adm(), d)).rejects.toThrow(/tax setting changed/); // the draft was made without VAT
    await expect(withActor(adm(), (tx) => saveFinanceSettings(tx, { ...fin, trn: "OM1100012345", invoicePrefix: "QT" }))).rejects.toThrow(/own prefix/);
    const q2 = await draft();
    expect(await issueDoc(adm(), q2)).toMatch(/^QT-\d{4}-0001$/);
    const { doc } = await getDoc(adm(), q2);
    expect([doc.currency, !!doc.issueDate, !!doc.validUntil, (doc.seller as { trn: string }).trn]).toEqual(["OMR", true, true, "OM1100012345"]);
  });

  it("a changed currency keeps old documents and reports apart; figures with no source are zero", async () => {
    const empty = await financeReport(adm(), { from: "2026-01-01", to: "2026-12-31" });
    expect(Object.is(empty.vat.output, 0) && Object.is(empty.pl.income, 0)).toBe(true); // never minus zero
    expect(empty.cash.every((c) => c.balance === 0 && !c.entries.length)).toBe(true);
    const inv = await saveDraft(adm(), { kind: "invoice", contactId, issueDate: "2026-11-01", dueDate: "2026-11-08", lines: [{ description: "a", qty: 1, unitPrice: "150" }] });
    await issueDoc(adm(), inv);
    const open = await saveDraft(adm(), { kind: "invoice", contactId, lines: [{ description: "b", qty: 1, unitPrice: "9" }] });
    await q(`INSERT INTO setting (company_id, key, value) VALUES ($1,'settings.region','{"country":"OM","currency":"OMR"}')`, [CO]);
    await expect(issueDoc(adm(), open)).rejects.toThrow(/currency changed/);
    const bank = (await listAccounts(adm())).find((a) => a.kind === "bank")!;
    await addPayment(adm(), { docId: inv, amount: "150", method: "bank_transfer", accountId: bank.id, date: "2026-11-02" } as never);
    const range = { from: "2026-11-01", to: "2026-12-31" };
    const omr = await financeReport(adm(), range);
    expect([omr.currency, omr.currencies, omr.pl.income, omr.cash.find((c) => c.id === bank.id)!.balance]).toEqual(["OMR", ["OMR", "AED"], 0, 0]);
    const aed = await financeReport(adm(), { ...range, currency: "AED" });
    const b = aed.cash.find((c) => c.id === bank.id)!;
    expect([aed.pl.income, b.balance, b.before, b.in, b.out, b.entries.length]).toEqual([15000, 15000, 0, 15000, 0, 1]);
    expect(await balanced()).toBe(true);
  });

  it("a period ending in the future does not make an invoice late today", async () => {
    const inv = await saveDraft(adm(), { kind: "invoice", contactId, lines: [{ description: "a", qty: 1, unitPrice: "10" }] }); // due in a week
    await issueDoc(adm(), inv);
    const { receivables } = await financeReport(adm(), { from: "2026-01-01", to: "2099-12-31" });
    expect([receivables.total, receivables.aging.current, receivables.open[0].days <= 0]).toEqual([1000, 1000, true]);
  });

  it("undoing an expense dated ahead leaves no balance behind on any day", async () => {
    const acc = await listAccounts(adm());
    const bank = acc.find((a) => a.kind === "bank")!;
    const id = await addExpense(adm(), { accountId: acc.find((a) => a.code === "6000")!.id, paidFromAccountId: bank.id, net: "150", date: "2099-06-01" });
    await voidExpense(adm(), id, "خطأ");
    for (const to of ["2027-12-31", "2099-12-31"]) expect((await financeReport(adm(), { from: "2026-01-01", to })).cash.find((c) => c.id === bank.id)!.balance).toBe(0);
  });

  it("delivery notes: partial, then the rest; the customer confirms by signature or link; no money moves", async () => {
    const inv = await saveDraft(adm(), { kind: "invoice", contactId, lines: [{ description: "كراسي", qty: 10, unitPrice: "50" }, { description: "تركيب", qty: 1, unitPrice: "200" }] });
    await issueDoc(adm(), inv);
    const journals = (await q(`SELECT count(*)::int n FROM fin_journal`))[0].n;
    const st = await deliveryStatus(adm(), inv);
    const [chairs, setup] = st.lines;
    await expect(createDelivery(adm(), inv, { lines: [{ lineId: chairs.lineId, qty: 11 }] })).rejects.toThrow(/more than what is left/);
    const d1 = await createDelivery(adm(), inv, { lines: [{ lineId: chairs.lineId, qty: 4 }] });
    expect(d1.number).toMatch(/^DN-\d{4}-0001$/);
    expect((await deliveryStatus(adm(), inv)).state).toBe("partial");
    const d2 = await createDelivery(adm(), inv, { lines: [{ lineId: chairs.lineId, qty: 6 }, { lineId: setup.lineId, qty: 1 }] });
    expect((await deliveryStatus(adm(), inv)).state).toBe("full");
    expect((await getDoc(adm(), inv)).doc.deliveredAt).not.toBeNull();
    expect((await q(`SELECT count(*)::int n FROM fin_journal`))[0].n).toBe(journals);
    // the customer confirms d1 with a signature, d2 through the link
    const t1 = (await getDoc(adm(), d1.id)).doc.publicToken;
    const t2 = (await getDoc(adm(), d2.id)).doc.publicToken;
    await expect(respondByToken(t1, { accept: true, name: "سالم", signature: "javascript:x" }, app.db)).rejects.toThrow(/signature/);
    await respondByToken(t1, { accept: true, name: "سالم", signature: "data:image/png;base64,iVBORw0KGgo=" }, app.db);
    await respondByToken(t2, { accept: true, name: "سالم" }, app.db);
    const [a, b] = [(await getDoc(adm(), d1.id)).doc, (await getDoc(adm(), d2.id)).doc];
    expect([a.status, a.acceptedMethod, a.acceptedBy]).toEqual(["accepted", "signature", "سالم"]);
    expect([b.status, b.acceptedMethod, b.acceptedSignature]).toEqual(["accepted", "link", null]);
    expect((await q(`SELECT count(*)::int n FROM automation_job WHERE event='delivery.confirmed'`))[0].n).toBe(2);
    // a company that requires a signature refuses a link-only confirmation; a voided note frees its quantity
    const d3inv = await saveDraft(adm(), { kind: "invoice", contactId, lines: [{ description: "باب", qty: 1, unitPrice: "900" }] });
    await issueDoc(adm(), d3inv);
    await withActor(adm(), (tx) => saveFinanceSettings(tx, { vatRegistered: false, trn: "", defaultTaxRate: 5, quotePrefix: "QT", invoicePrefix: "INV", creditPrefix: "CN", paymentTermsDays: 7, quoteValidDays: 14, notes: "", terms: "", bankDetails: "", deliveryConfirm: "signature" }));
    const [door] = (await deliveryStatus(adm(), d3inv)).lines;
    const d3 = await createDelivery(adm(), d3inv, { lines: [{ lineId: door.lineId, qty: 1 }] });
    await expect(respondByToken((await getDoc(adm(), d3.id)).doc.publicToken, { accept: true, name: "x" }, app.db)).rejects.toThrow(/signature is required/);
    await voidDelivery(adm(), d3.id, "لم يُرسل");
    expect((await deliveryStatus(adm(), d3inv)).state).toBe("none");
  });

  it("every payment is a numbered receipt with its own customer link; the design is saved and checked", async () => {
    const inv = await saveDraft(adm(), { kind: "invoice", contactId, lines: [{ description: "خدمة", qty: 1, unitPrice: "300" }] });
    await issueDoc(adm(), inv);
    const p1 = await addPayment(adm(), { docId: inv, amount: "100", method: "cash" });
    await addPayment(adm(), { docId: inv, amount: "100", method: "cash" });
    const rows = await q(`SELECT number, public_token FROM fin_payment ORDER BY created_at`);
    expect(rows.map((r) => r.number)).toEqual([expect.stringMatching(/^RC-\d{4}-0001$/), expect.stringMatching(/^RC-\d{4}-0002$/)]);
    const r = await receiptByToken(rows[0].public_token, app.db);
    expect(r?.payment.id).toBe(p1.id);
    expect(r?.doc.id).toBe(inv);
    expect(await receiptByToken("x".repeat(24), app.db)).toBeNull();
    await saveDesignFor(adm(), { layout: "modern", accent: "#1d4ed8", font: "cairo", footer: "شكراً" });
    // the stamp is set only by an upload, removed by its own action, and never taken from the form
    await saveDesignFor(adm(), (await designFor(adm())).design, { set: "files/stamp.png" });
    await saveDesignFor(adm(), { ...(await designFor(adm())).design, stamp: "../other-company/secret.png" });
    expect((await designFor(adm())).design.stamp).toBe("files/stamp.png");
    await saveDesignFor(adm(), (await designFor(adm())).design, { set: "" });
    expect((await designFor(adm())).design.stamp).toBe("");
    expect((await designFor(adm())).design).toMatchObject({ layout: "modern", accent: "#1d4ed8", font: "cairo", showLogo: true, footer: "شكراً" });
    await expect(saveDesignFor(adm(), { layout: "x" })).rejects.toThrow();
    await expect(saveDesignFor({ ...adm(), role: "agent" as never }, { layout: "classic" })).rejects.toThrow(/admin/);
  });

  it("expenses tied to an invoice give the job's profit; tying never touches the books", async () => {
    const inv = await saveDraft(adm(), { kind: "invoice", contactId, lines: [{ description: "مشروع", qty: 1, unitPrice: "1000" }] });
    await issueDoc(adm(), inv);
    const acc = await listAccounts(adm());
    const rent = acc.find((a) => a.code === "6000")!;
    const bank = acc.find((a) => a.kind === "bank")!;
    await addExpense(adm(), { docId: inv, accountId: rent.id, paidFromAccountId: bank.id, net: "300" });
    const later = await addExpense(adm(), { accountId: rent.id, paidFromAccountId: bank.id, net: "150" });
    const journals = (await q(`SELECT count(*)::int n FROM fin_journal_line`))[0].n;
    await linkExpense(adm(), later, inv);
    expect((await q(`SELECT count(*)::int n FROM fin_journal_line`))[0].n).toBe(journals);
    const [j] = await jobProfit(adm(), { docId: inv });
    expect([j.revenue, j.costs, j.profit, j.margin, j.expenses]).toEqual([100000, 45000, 55000, 55, 2]);
    await linkExpense(adm(), later, null);
    expect((await jobProfit(adm(), { docId: inv }))[0].profit).toBe(70000);
    const quote = await saveDraft(adm(), { kind: "quote", contactId, lines: [{ description: "x", qty: 1, unitPrice: "1" }] });
    await expect(linkExpense(adm(), later, quote)).rejects.toThrow(/tied to an invoice/);
  });

  it("companies never see each other's books", async () => {
    const inv = await saveDraft(adm(), { kind: "invoice", contactId, lines: [{ description: "a", qty: 1, unitPrice: "10" }] });
    await issueDoc(adm(), inv);
    expect(await listDocs(adm(OTHER_CO), { kind: "invoice" })).toHaveLength(0);
    await expect(getDoc(adm(OTHER_CO), inv)).rejects.toThrow();
    await expect(addPayment(adm(OTHER_CO), { docId: inv, amount: "1", method: "cash" })).rejects.toThrow();
  });
});
