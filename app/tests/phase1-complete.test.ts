import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO, OTHER_CO } from "./helpers";
import { calcTotals } from "../src/lib/finance/money";
import { addPayment, creditNote, getDoc, issueDoc, quoteToInvoice, saveDraft } from "../src/lib/finance/service";
import { askDiscount, decideDiscount } from "../src/lib/finance/discount";
import { customerStatement, sendDoc, sendDraft, sentLog } from "../src/lib/finance/sending";
import { setUserPermissions } from "../src/lib/platform/companies";
import { setTestTransport } from "../src/lib/mail/mailer";
import { withActor } from "../src/db/client";
import { SEARCH_GROUPS, searchAll } from "../src/lib/search";

/** Order of 2027-01-02: discounts and approval, sending on purpose, customer statement. */
const app = appDb();
const owner = ownerDb();
const q = async (sql: string, p: unknown[] = []) => (await owner.pool.query(sql, p)).rows;
const adm = { kind: "user" as const, userId: "adm1", role: "admin" as const, companyId: CO };
const emp = { kind: "user" as const, userId: "emp1", role: "agent" as const, companyId: CO };
const emp2 = { kind: "user" as const, userId: "emp2", role: "agent" as const, companyId: CO };
let contactId: string;
const setting = (key: string, v: object) => q(`INSERT INTO setting (company_id, key, value) VALUES ($1,$2,$3) ON CONFLICT (company_id, key) DO UPDATE SET value = $3`, [CO, key, JSON.stringify(v)]);

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  for (const [id, role] of [["adm1", "admin"], ["emp1", "agent"], ["emp2", "agent"]]) await q(`INSERT INTO "user" (id, name, email, role, company_id, email_verified) VALUES ($1,$1,$1||'@co.test',$2,$3,true)`, [id, role, CO]);
  [{ id: contactId }] = await q(`INSERT INTO contact (company_id, phone, name, email, owner_user_id) VALUES ($1,'971500000001','عميل تجريبي','c@example.test','emp1') RETURNING id`, [CO]);
  await q(`INSERT INTO whatsapp_number (company_id, label, type, status, device_id, owner_user_id) VALUES ($1,'رقم','sales','connected','dev1','emp1')`, [CO]);
  await setting("settings.company", { legalNameAr: "شركة الاختبار" });
  await setting("settings.finance", { vatStatus: "not_registered", discountCap: 10 });
});
afterAll(async () => {
  setTestTransport(null);
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});
const line = (more: object = {}) => ({ description: "خدمة", qty: 1, unitPrice: "1000", taxRate: 5, ...more });

describe("discount arithmetic", () => {
  it("line, then total, then tax on what is left, to the last fils", () => {
    const t = calcTotals([line({ discountAmount: "100" }), line({ unitPrice: "500", discountPct: 10 })], "AED", true, { kind: "amount", value: "50" });
    // 1000-100=900, 500-50=450 → 1350; minus 50 = 1300; tax 5% = 65
    expect(t).toMatchObject({ subtotal: 150000, lineDiscount: 15000, docDiscount: 5000, discount: 20000, net: 130000, tax: 6500, total: 136500 });
    expect(t.lines.reduce((n, l) => n + l.share, 0)).toBe(5000);
    // A third each of 0.010: no baisa is lost or invented.
    const s = calcTotals([1, 1, 1].map(() => line({ unitPrice: "1" })), "OMR", false, { kind: "amount", value: "0.010" });
    expect(s.lines.map((l) => l.share)).toEqual([4, 3, 3]);
    expect(s.total).toBe(2990);
  });
  it("refuses a discount above what it is taken from, and a negative one", () => {
    expect(() => calcTotals([line({ discountAmount: "1000.01" })], "AED", false)).toThrow(/more than the line/);
    expect(() => calcTotals([line()], "AED", false, { kind: "amount", value: "1000.01" })).toThrow(/more than the total/);
    expect(() => calcTotals([line()], "AED", false, { kind: "amount", value: "-1" })).toThrow(/negative/);
    expect(() => calcTotals([line()], "AED", false, { kind: "pct", value: "101" })).toThrow(/between/);
    expect(calcTotals([line()], "AED", false, { kind: "pct", value: "100" }).total).toBe(0);
  });
  it("different tax rates: each line's tax is on its own share", () => {
    const t = calcTotals([line({ unitPrice: "100", taxRate: 5 }), line({ unitPrice: "100", taxRate: 0 })], "AED", true, { kind: "pct", value: 50 });
    expect(t).toMatchObject({ net: 10000, tax: 250, total: 10250 });
  });
});

describe("discount cap and approval", () => {
  const draft = (by: typeof emp | typeof adm, pct: number, id?: string) => saveDraft(by, { id, kind: "invoice", contactId, lines: [line()], discount: { kind: "pct", value: pct } });

  it("an employee issues up to the cap; above it only after a manager agrees, and all of it is logged", async () => {
    await issueDoc(emp, await draft(emp, 10));
    const id = await draft(emp, 20);
    await expect(issueDoc(emp, id)).rejects.toThrow(/manager's approval/);
    await expect(askDiscount(emp, id, "  ")).rejects.toThrow(/reason/);
    await askDiscount(emp, id, "عميل دائم");
    expect((await q(`SELECT user_id FROM notification WHERE kind='discount_asked'`)).map((r) => r.user_id)).toEqual(["adm1"]);
    await expect(issueDoc(emp, id)).rejects.toThrow(/manager's approval/);
    await expect(decideDiscount(emp, id, { ok: true, pct: 20 })).rejects.toThrow(/forbidden/);
    await expect(decideDiscount(adm, id, { ok: true, pct: 15 })).rejects.toThrow(/changed/);
    await decideDiscount(adm, id, { ok: true, pct: 20 });
    await issueDoc(emp, id);
    const acts = (await q(`SELECT action, data FROM audit_log WHERE entity_id=$1 ORDER BY id`, [id])).map((r) => r.action);
    expect(acts).toEqual(["discount.requested", "discount.approved", "invoice.issued"]);
    const [iss] = await q(`SELECT data FROM audit_log WHERE entity_id=$1 AND action='invoice.issued'`, [id]);
    expect(iss.data).toMatchObject({ discountPct: 20, discountReason: "عميل دائم", discountApprovedBy: "adm1" });
    const [{ net }] = await q(`SELECT (sum(l.credit-l.debit))::numeric(16,2)::text net FROM fin_journal_line l JOIN fin_journal j ON j.id=l.journal_id JOIN fin_account a ON a.id=l.account_id WHERE j.source_id=$1 AND a.kind='sales'`, [id]);
    expect(net).toBe("800.00");
  });

  it("raising the discount after the approval asks again; lowering it does not", async () => {
    const id = await draft(emp, 20);
    await askDiscount(emp, id, "x");
    await decideDiscount(adm, id, { ok: true, pct: 20 });
    await draft(emp, 15, id);
    expect((await getDoc(emp, id)).doc.discountState).toBe("approved");
    await draft(emp, 30, id);
    expect((await getDoc(emp, id)).doc.discountState).toBeNull();
    await expect(issueDoc(emp, id)).rejects.toThrow(/manager's approval/);
  });

  it("a refusal needs words and leaves the draft closed to issuing; a big line discount cannot hide", async () => {
    const id = await saveDraft(emp, { kind: "quote", contactId, lines: [line({ unitPrice: "100", discountAmount: "100" }), line({ unitPrice: "100" })] });
    await askDiscount(emp, id, "x");
    await expect(decideDiscount(adm, id, { ok: false, pct: 50 })).rejects.toThrow(/reason/);
    await decideDiscount(adm, id, { ok: false, pct: 50, note: "كثير" });
    await expect(issueDoc(emp, id)).rejects.toThrow(/manager's approval/);
  });

  it("no cap chosen yet: the protection is on, every employee discount waits for an admin", async () => {
    await setting("settings.finance", { vatStatus: "not_registered" });
    await expect(issueDoc(emp, await draft(emp, 1))).rejects.toThrow(/manager's approval/);
    await issueDoc(emp, await draft(emp, 0));
    await issueDoc(adm, await draft(adm, 50));
    await setting("settings.finance", { vatStatus: "not_registered", discountCap: 100 });
    await issueDoc(emp, await draft(emp, 50));
  });

  it("the employee's own cap wins over the company's; whoever may approve has none; managers have none", async () => {
    await setUserPermissions(adm, "emp1", { finance: { level: "write" }, contacts: { level: "write" } }, undefined, { maxDiscount: 25 });
    await issueDoc(emp, await draft(emp, 25));
    await setUserPermissions(adm, "emp1", { finance: { level: "write", extras: { approve_discount: true } } }, undefined, { maxDiscount: 0 });
    await issueDoc(emp, await draft(emp, 60));
    await issueDoc(adm, await draft(adm, 90));
  });

  it("an accepted quote's discount goes into its invoice as it was offered", async () => {
    const id = await saveDraft(adm, { kind: "quote", contactId, lines: [line({ discountAmount: "50" })], discount: { kind: "amount", value: "300" } });
    await issueDoc(adm, id);
    const inv = await quoteToInvoice(emp, id);
    const d = (await getDoc(emp, inv)).doc;
    expect(d).toMatchObject({ total: "650.000", docDiscount: "300.000", discountKind: "amount" });
    await issueDoc(emp, inv);
    const cn = await creditNote(adm, inv, "خطأ");
    expect((await getDoc(adm, cn.id)).doc).toMatchObject({ total: "650.000", docDiscount: "300.000" });
  });
});

describe("sending a document on purpose", () => {
  const invoice = async () => {
    const id = await saveDraft(emp, { kind: "invoice", contactId, lines: [line()] });
    await issueDoc(emp, id);
    return id;
  };
  it("nothing goes without the confirmation; then the exact words and the sender are kept", async () => {
    await setting("settings.finance", { vatStatus: "not_registered", reminderText: "{{contact.name}}: {{document.number}} {{document.balance}}" });
    const id = await invoice();
    const d = await sendDraft(emp, id);
    expect(d).toMatchObject({ canRemind: true, email: "c@example.test" });
    expect(d.reminder).toMatch(/^عميل تجريبي: \u200eINV-\d{4}-0001\u200e 1,000\.00/);
    await expect(sendDoc(emp, id, { kind: "reminder", channel: "whatsapp", text: d.reminder, approved: false }, "https://x.test")).rejects.toThrow(/confirm/);
    await expect(sendDoc(emp, id, { kind: "reminder", channel: "whatsapp", text: " ", approved: true }, "https://x.test")).rejects.toThrow(/write the reminder/);
    expect(await q(`SELECT 1 FROM message`)).toHaveLength(0);
    await sendDoc(emp, id, { kind: "reminder", channel: "whatsapp", text: d.reminder, approved: true }, "https://x.test");
    const [m] = await q(`SELECT body, status, origin FROM message`);
    expect(m).toMatchObject({ status: "scheduled", origin: "finance" });
    const [log] = await sentLog(emp, id);
    expect(log).toMatchObject({ kind: "reminder", channel: "whatsapp", sentTo: "971500000001", body: m.body, sentByName: "emp1" });
    expect(await sentLog(emp2, id)).toHaveLength(0);
  });
  it("email goes to the address shown; a failed one is not logged as sent", async () => {
    const id = await invoice();
    const out: { to: string; html: string; subject: string }[] = [];
    setTestTransport({ sendMail: async (x) => void out.push(x) });
    await expect(sendDoc(emp, id, { kind: "document", channel: "email", text: "", email: "nope", approved: true }, "https://x.test")).rejects.toThrow(/email is not right/);
    await sendDoc(emp, id, { kind: "document", channel: "email", text: "<b>تفضل</b>", email: "c@example.test", approved: true }, "https://x.test");
    expect(out).toHaveLength(1);
    expect(out[0].subject).toContain("شركة الاختبار");
    expect(out[0].html).toContain("&lt;b&gt;");
    setTestTransport({ sendMail: async () => { throw new Error("down"); } });
    await expect(sendDoc(emp, id, { kind: "document", channel: "email", text: "", email: "c@example.test", approved: true }, "https://x.test")).rejects.toThrow(/could not be sent/);
    expect(await sentLog(emp, id)).toHaveLength(1);
  });
  it("never to whoever asked not to be contacted, and no reminder for a paid invoice", async () => {
    const id = await invoice();
    await q(`UPDATE contact SET dnd = true`);
    for (const channel of ["whatsapp", "email"] as const) await expect(sendDoc(emp, id, { kind: "reminder", channel, text: "x", email: "c@example.test", approved: true }, "https://x.test")).rejects.toThrow(/not to be contacted/);
    await q(`UPDATE contact SET dnd = false`);
    await addPayment(emp, { docId: id, amount: "1000", method: "cash" });
    await expect(sendDoc(emp, id, { kind: "reminder", channel: "whatsapp", text: "x", approved: true }, "https://x.test")).rejects.toThrow(/unpaid invoice/);
  });
});

describe("customer statement", () => {
  it("opening, entries and closing add up; cancelled pairs cancel out; drafts and other people's customers stay out", async () => {
    const make = async (date: string, price: string) => {
      const id = await saveDraft(emp, { kind: "invoice", contactId, issueDate: date, lines: [line({ unitPrice: price })] });
      await issueDoc(emp, id);
      return id;
    };
    const a = await make("2026-11-10", "100");
    await make("2026-12-05", "200");
    const c = await make("2026-12-06", "70");
    await addPayment(emp, { docId: a, amount: "40", method: "cash", date: "2026-12-10" });
    await creditNote(adm, c, "خطأ");
    await saveDraft(emp, { kind: "invoice", contactId, lines: [line()] });
    const s = (await customerStatement(emp, contactId, { from: "2026-12-01", to: "2027-12-31" }))!;
    expect(s.opening).toBe(10000);
    expect(s.rows.map((r) => r.kind)).toEqual(["invoice", "invoice", "payment", "credit_note"]);
    expect([s.debit, s.credit, s.closing]).toEqual([27000, 11000, 26000]);
    expect(s.rows.at(-1)!.balance).toBe(s.closing);
    expect(await customerStatement(emp2, contactId, { from: "2026-12-01", to: "2026-12-31" })).toBeNull();
    expect(await customerStatement({ ...adm, companyId: OTHER_CO }, contactId, { from: "2026-12-01", to: "2026-12-31" })).toBeNull();
  });
});

describe("finance search by name", () => {
  it("finds only that customer's documents", async () => {
    const { listDocs } = await import("../src/lib/finance/service");
    await saveDraft(emp, { kind: "invoice", contactId, lines: [line()] });
    expect(await listDocs(adm, { kind: "invoice", q: "غير موجود" })).toHaveLength(0);
    expect(await listDocs(adm, { kind: "invoice", q: "عميل" })).toHaveLength(1);
    await withActor(adm, async () => undefined);
  });
});

describe("one search for everything (item 8)", () => {
  const ALL = SEARCH_GROUPS;
  const setup = async () => {
    await q(`INSERT INTO work_item_type (id, company_id, key, name_ar, name_en, stages, fields) VALUES ('11111111-1111-4111-8111-111111111111',$1,'sales','طلبات','Sales','[{"key":"new","labelAr":"جديد","labelEn":"New"}]','[]')`, [CO]);
    const [{ id: other }] = await q(`INSERT INTO contact (company_id, phone, name, owner_user_id) VALUES ($1,'971500000002','أحمد الهاشمي','emp2') RETURNING id`, [CO]);
    await q(`UPDATE contact SET name = 'احمد العامري' WHERE id = $1`, [contactId]);
    for (const c of [contactId, other]) await q(`INSERT INTO work_item (company_id, type_id, contact_id, stage, title) VALUES ($1,'11111111-1111-4111-8111-111111111111',$2,'new','طلب مكتب')`, [CO, c]);
    const [{ id: n }] = await q(`SELECT id FROM whatsapp_number LIMIT 1`);
    for (const c of [contactId, other]) await q(`INSERT INTO conversation (company_id, number_id, contact_id, last_message_at) VALUES ($1,$2,$3,now())`, [CO, n, c]);
    await issueDoc(adm, await saveDraft(adm, { kind: "invoice", contactId, lines: [line()] }));
    await issueDoc(adm, await saveDraft(adm, { kind: "quote", contactId: other, lines: [line()] }));
    return other;
  };
  const counts = (r: Awaited<ReturnType<typeof searchAll>>) => Object.fromEntries(ALL.map((g) => [g, r[g].length]));

  it("finds a person by name however it is spelled, or by any writing of the number, grouped", async () => {
    await setup();
    expect(counts(await searchAll(adm, "أحمد", ALL))).toEqual({ contacts: 2, chats: 2, cards: 2, tasks: 0, quotes: 1, invoices: 1 });
    for (const n of ["+971 50 000 0001", "0500000001".slice(1), "٥٠٠٠٠٠٠٠١"]) expect((await searchAll(adm, n, ALL)).contacts.map((c) => c.id), n).toEqual([contactId]);
    const [{ number }] = await q(`SELECT number FROM fin_doc WHERE kind='invoice'`);
    expect((await searchAll(adm, number, ALL)).invoices.map((i) => i.title)).toEqual([number]);
    expect(counts(await searchAll(adm, "العامري احمد", ALL)).contacts).toBe(1);
  });
  it("an employee finds only what they could open; a closed feature gives nothing; odd input is harmless", async () => {
    const other = await setup();
    const r = await searchAll(emp, "احمد", ALL);
    expect(r.contacts.map((c) => c.id)).toEqual([contactId]);
    expect(JSON.stringify(r)).not.toContain(other);
    expect(JSON.stringify(r)).not.toContain("الهاشمي");
    expect(counts(r)).toMatchObject({ chats: 1, cards: 1, quotes: 0 });
    expect(counts(await searchAll(emp, "971500000002", ALL))).toEqual({ contacts: 0, chats: 0, cards: 0, tasks: 0, quotes: 0, invoices: 0 });
    expect(counts(await searchAll(adm, "احمد", ["contacts"]))).toEqual({ contacts: 2, chats: 0, cards: 0, tasks: 0, quotes: 0, invoices: 0 });
    expect(counts(await searchAll({ ...adm, companyId: OTHER_CO }, "احمد", ALL)).contacts).toBe(0);
    for (const odd of ["%", "a", "(((", "\\\\", "'; drop table contact; --", "[أ", "99999999999999999999"]) expect(counts(await searchAll(adm, odd, ALL)).contacts, odd).toBe(0);
  });
});

it("every webhook event has its name in both languages (two new ones showed as raw keys)", async () => {
  const { WEBHOOK_EVENTS } = await import("../src/lib/integrations/catalog");
  for (const l of ["ar", "en"]) {
    const m = (await import(`../messages/${l}.json`)).default.integrations as Record<string, string>;
    expect(WEBHOOK_EVENTS.filter((e) => !m[`ev_${e.replace(".", "_")}`]), l).toEqual([]);
  }
});

it("nobody is sent to the home page without being told why", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const silent = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && /redirect\("\/"\)|\? "\/" : "\/platform"/.test(readFileSync(`src/${f}`, "utf8")));
  // Not refusals: leaving a company, finishing or skipping the guided setup, a company that works again.
  expect(silent.sort()).toEqual(["app/(app)/start/actions.ts", "app/(app)/start/page.tsx", "app/platform/actions.ts", "app/unavailable/page.tsx"]);
});
