import { actorOf, getSessionUser } from "@/lib/auth";
import { hasExtra } from "@/lib/permissions/features";
import { financeReport } from "@/lib/finance/reports";
import { fromMinor } from "@/lib/finance/money";

const ok = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const cell = (v: string | number) => {
  const s = String(v);
  return /^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** The finance report as CSV (UTF-8 with BOM so Excel shows Arabic). */
export async function GET(req: Request) {
  const u = await getSessionUser();
  if (!u?.companyId) return new Response("unauthorized", { status: 401 });
  if (!hasExtra(u, u.companyFeatures, "finance", "reports")) return new Response("forbidden", { status: 403 });
  const url = new URL(req.url);
  const from = ok(url.searchParams.get("from"));
  const to = ok(url.searchParams.get("to"));
  if (!from || !to) return new Response("from and to are required", { status: 400 });
  const r = await financeReport(actorOf(u), { from, to, currency: url.searchParams.get("cur") ?? undefined });
  const m = (n: number) => fromMinor(n, r.currency);
  const rows: (string | number)[][] = [["section", "item", "amount", r.currency], ["period", `${from} → ${to}`, "", ""]];
  rows.push(["profit_loss", "income", m(r.pl.income)]);
  for (const x of r.pl.incomeRows) rows.push(["income", `${x.code} ${x.nameAr} / ${x.nameEn}`, m(x.amount)]);
  rows.push(["profit_loss", "expenses", m(r.pl.expenses)]);
  for (const x of r.pl.expenseRows) rows.push(["expense", `${x.code} ${x.nameAr} / ${x.nameEn}`, m(x.amount)]);
  rows.push(["profit_loss", "net", m(r.pl.net)]);
  rows.push(["vat", "output", m(r.vat.output)], ["vat", "input", m(r.vat.input)], ["vat", "net_due", m(r.vat.due)]);
  for (const [k, v] of Object.entries(r.receivables.aging)) rows.push(["receivables_aging", k, m(v)]);
  rows.push(["receivables", "total", m(r.receivables.total)]);
  for (const x of r.receivables.open) rows.push(["open_invoice", `${x.number} ${x.name} (due ${x.dueDate ?? ""})`, m(x.balance)]);
  for (const x of r.cash) rows.push(["cash_bank_opening", `${x.code} ${x.nameAr} / ${x.nameEn}`, m(x.before)], ["cash_bank_in", x.code, m(x.in)], ["cash_bank_out", x.code, m(x.out)], ["cash_bank", `${x.code} ${x.nameAr} / ${x.nameEn}`, m(x.balance)]);
  for (const x of r.sales) rows.push(["sales_by_customer", `${x.name} (${x.count})`, m(x.total)]);
  const csv = "\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="finance-${from}-${to}.csv"` } });
}
