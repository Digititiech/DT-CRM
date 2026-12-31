import { sql } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import { getCompanySettings } from "@/lib/settings/company";
import { toMinor } from "./money";

/**
 * Financial reports, all from the journal (so they always agree with each other):
 * profit & loss and VAT for a period; receivables (with aging) and cash/bank balances as at its end.
 * Amounts are returned in minor units of the company's currency.
 */
export async function financeReport(actor: Actor, p: { from: string; to: string }) {
  // The journal holds the whole company's figures, so the permission is checked here too, not only on the page.
  if (actor.kind === "user" && actor.role === "agent" && actor.fin !== "all") throw new Error("forbidden");
  return withActor(actor, async (tx) => {
    const cs = await getCompanySettings(tx);
    const cur = cs.region.currency;
    const m = (v: string | null) => toMinor(v ?? "0", cur);
    const rows = (
      await tx.execute<{ id: string; code: string; name_ar: string; name_en: string; type: string; kind: string | null; period: string; to_date: string }>(sql`
        select a.id, a.code, a.name_ar, a.name_en, a.type, a.kind,
          coalesce(sum(l.debit - l.credit) filter (where j.date between ${p.from} and ${p.to}), 0)::text as period,
          coalesce(sum(l.debit - l.credit) filter (where j.date <= ${p.to}), 0)::text as to_date
        from fin_account a
        left join fin_journal_line l on l.account_id = a.id
        left join fin_journal j on j.id = l.journal_id
        group by a.id order by a.code`)
    ).rows;
    const byKind = (k: string, col: "period" | "to_date") => rows.filter((r) => r.kind === k).reduce((a, r) => a + m(r[col]), 0);
    const incomeRows = rows.filter((r) => r.type === "income").map((r) => ({ code: r.code, nameAr: r.name_ar, nameEn: r.name_en, amount: -m(r.period) }));
    const expenseRows = rows.filter((r) => r.type === "expense").map((r) => ({ code: r.code, nameAr: r.name_ar, nameEn: r.name_en, amount: m(r.period) })).filter((r) => r.amount !== 0);
    const income = incomeRows.reduce((a, r) => a + r.amount, 0);
    const expenses = expenseRows.reduce((a, r) => a + r.amount, 0);
    const output = -byKind("vat_out", "period");
    const input = byKind("vat_in", "period");

    // Open invoices as at the end date, bucketed by days past due.
    const open = (
      await tx.execute<{ id: string; number: string; name: string | null; due_date: string | null; balance: string; days: number | null }>(sql`
        select d.id, d.number, d.buyer->>'name' as name, d.due_date::text as due_date,
          (d.total - coalesce((select sum(amount) from fin_payment p where p.doc_id = d.id and p.voided_at is null and p.date <= ${p.to}), 0))::text as balance,
          (${p.to}::date - d.due_date) as days
        from fin_doc d
        where d.kind = 'invoice' and d.status in ('issued','partially_paid','paid') and d.issue_date <= ${p.to}
        order by d.due_date nulls last`)
    ).rows
      .map((r) => ({ id: r.id, number: r.number, name: r.name ?? "", dueDate: r.due_date, balance: m(r.balance), days: r.days ?? 0 }))
      .filter((r) => r.balance > 0);
    const aging = { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90: 0 };
    for (const r of open) {
      const k = r.days <= 0 ? "current" : r.days <= 30 ? "d1_30" : r.days <= 60 ? "d31_60" : r.days <= 90 ? "d61_90" : "d90";
      aging[k] += r.balance;
    }

    const sales = (
      await tx.execute<{ name: string | null; contact_id: string | null; n: number; net: string; total: string }>(sql`
        select d.buyer->>'name' as name, d.contact_id, count(*)::int as n, sum(d.total - d.tax_total)::text as net, sum(d.total)::text as total
        from fin_doc d
        where d.kind = 'invoice' and d.status <> 'draft' and d.status <> 'void' and d.issue_date between ${p.from} and ${p.to}
        group by 1, 2 order by sum(d.total) desc limit 20`)
    ).rows.map((r) => ({ name: r.name ?? "", contactId: r.contact_id, count: r.n, net: m(r.net), total: m(r.total) }));

    return {
      currency: cur,
      from: p.from,
      to: p.to,
      pl: { income, expenses, net: income - expenses, incomeRows, expenseRows },
      vat: { output, input, due: output - input },
      receivables: { total: byKind("receivable", "to_date"), aging, open: open.slice(0, 100) },
      cash: rows.filter((r) => r.kind === "cash" || r.kind === "bank").map((r) => ({ id: r.id, code: r.code, nameAr: r.name_ar, nameEn: r.name_en, balance: m(r.to_date) })),
      sales,
    };
  });
}

export type FinanceReport = Awaited<ReturnType<typeof financeReport>>;
