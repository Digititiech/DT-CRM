import { getDates } from "@/lib/dates-server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature, abilities } from "@/lib/guard";
import { financeReport } from "@/lib/finance/reports";
import { jobProfit } from "@/lib/finance/service";
import { Money } from "../_ui/bits";
import { PeriodBar, periodOf } from "../_ui/period";

const SOURCES = ["payment", "payment.void", "expense", "expense.void"];

/** Profit & loss, VAT, receivables aging, cash balances and top customers — all from the journal. */
export default async function FinanceReports({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; p?: string; cur?: string }> }) {
  const user = await requireFeature("finance");
  if (!abilities(user).extra("finance", "reports")) redirect("/finance");
  const t = await getTranslations("finance");
  const locale = await getLocale();
  const sp = await searchParams;
  const per = periodOf(sp);
  const dt = await getDates();
  const r = await financeReport(actorOf(user), { ...per, currency: sp.cur });
  const jobs = await jobProfit(actorOf(user), { ...per, currency: r.currency });
  const jt = jobs.reduce((x, j) => ({ revenue: x.revenue + j.revenue, costs: x.costs + j.costs }), { revenue: 0, costs: 0 });
  const cur = r.currency;
  const m = (v: number, b?: boolean) => <Money v={v} cur={cur} locale={locale} className={b ? "font-bold" : ""} />;
  const name = (x: { nameAr: string; nameEn: string }) => (locale === "ar" ? x.nameAr : x.nameEn);
  const card = "rounded-[14px] border border-line bg-surface p-4";
  const row = "flex items-center justify-between gap-3 border-t border-line-soft py-2 first:border-t-0";
  const asAt = t("r_asAt", { d: dt.day(r.asOf) });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <PeriodBar path="/finance/reports" {...per} />
        <span className="flex-1" />
        <a href={`/api/finance/report?from=${per.from}&to=${per.to}&cur=${cur}`} className="flex h-9 items-center rounded-[10px] border border-line px-3 text-sm hover:bg-background print:hidden">{t("r_export")}</a>
      </div>
      {r.currencies.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 rounded-[14px] border border-line bg-surface p-3 text-sm print:hidden">
          <span className="text-muted">{t("r_currencies")}</span>
          {r.currencies.map((c) => (
            <Link key={c} href={`/finance/reports?from=${per.from}&to=${per.to}&cur=${c}`} aria-current={c === cur ? "page" : undefined} className={`flex h-9 items-center rounded-[10px] border px-3 font-semibold ${c === cur ? "border-brand bg-brand-soft text-brand-dark" : "border-line"}`}>{c}</Link>
          ))}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={card}>
          <h2 className="font-semibold">{t("r_pl")}</h2>
          <p className="mb-2 text-xs text-subtle">{t("r_plHelp")}</p>
          <div className={row}><span className="font-medium">{t("r_income")}</span>{m(r.pl.income, true)}</div>
          {r.pl.incomeRows.filter((x) => x.amount).map((x) => <div key={x.code} className={`${row} ps-4 text-sm text-gray-700`}><span>{name(x)}</span>{m(x.amount)}</div>)}
          <div className={row}><span className="font-medium">{t("r_expenses")}</span>{m(r.pl.expenses, true)}</div>
          {r.pl.expenseRows.map((x) => <div key={x.code} className={`${row} ps-4 text-sm text-gray-700`}><span>{name(x)}</span>{m(x.amount)}</div>)}
          <div className={`${row} border-t-2 border-ink pt-3`}>
            <span className="text-[15px] font-bold">{r.pl.net >= 0 ? t("r_net") : t("r_loss")}</span>
            <Money v={Math.abs(r.pl.net)} cur={cur} locale={locale} className={`text-[17px] font-bold ${r.pl.net >= 0 ? "text-emerald-700" : "text-red-700"}`} />
          </div>
        </section>
        <section className={card}>
          <h2 className="font-semibold">{t("r_vat")}</h2>
          <p className="mb-2 text-xs text-subtle">{t("r_vatHelp")}</p>
          <div className={row}><span>{t("r_vatOut")}</span>{m(r.vat.output)}</div>
          <div className={row}><span>{t("r_vatIn")}</span>{m(r.vat.input)}</div>
          <div className={`${row} border-t-2 border-ink pt-3`}><span className="font-bold">{r.vat.due >= 0 ? t("r_vatDue") : t("r_vatRefund")}</span>{m(Math.abs(r.vat.due), true)}</div>
          <p className="mt-2 text-xs text-subtle">{t("r_vatNote")}</p>
        </section>
        <section className={card}>
          <h2 className="font-semibold">{t("r_aging")}</h2>
          <p className="mb-2 text-xs text-subtle">{t("r_agingHelp")} {asAt}</p>
          {(["current", "d1_30", "d31_60", "d61_90", "d90"] as const).map((k) => (
            <div key={k} className={row}><span className={k === "d90" && r.receivables.aging[k] ? "text-red-700" : ""}>{t(`r_${k}`)}</span>{m(r.receivables.aging[k])}</div>
          ))}
          <div className={`${row} border-t-2 border-ink pt-3`}><span className="font-bold">{t("ov_open")}</span>{m(r.receivables.total, true)}</div>
          {r.receivables.open.length > 0 && (
            <ul className="mt-3 flex max-h-56 flex-col gap-1 overflow-auto text-sm">
              {r.receivables.open.map((x) => (
                <li key={x.id} className="flex items-center gap-2">
                  <Link href={`/finance/docs/${x.id}`} dir="ltr" className="text-brand underline">{x.number}</Link>
                  <span className="flex-1 truncate text-gray-700">{x.name}</span>
                  {x.days > 0 && <span className="text-xs text-red-700">{t("r_days", { n: x.days })}</span>}
                  {m(x.balance)}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={card}>
          <h2 className="font-semibold">{t("r_cash")}</h2>
          <p className="mb-2 text-xs text-subtle">{t("r_cashHelp")} {asAt}</p>
          {r.cash.map((x) => (
            <div key={x.id} className="border-t border-line-soft py-2 first:border-t-0">
              <div className="flex items-center justify-between gap-3"><span className="font-medium">{name(x)}</span>{m(x.balance, true)}</div>
              {x.entries.length > 0 && (
                <>
                  <dl className="mt-1 grid grid-cols-3 gap-2 text-xs text-muted">
                    <div><dt>{t("r_before")}</dt><dd>{m(x.before)}</dd></div>
                    <div><dt>{t("r_in")}</dt><dd>{m(x.in)}</dd></div>
                    <div><dt>{t("r_out")}</dt><dd>{m(x.out)}</dd></div>
                  </dl>
                  <details className="mt-1 text-xs">
                    <summary className="cursor-pointer text-brand">{t("r_entries")}</summary>
                    <ul className="mt-1 flex flex-col gap-1">
                      {x.entries.map((e, i) => (
                        <li key={i} className="flex items-baseline gap-2">
                          <span dir="ltr" className="tabular-nums text-subtle">{dt.day(e.date)}</span>
                          <span className="min-w-0 flex-1 truncate">{t(`src_${SOURCES.includes(e.source) ? e.source.replace(".", "_") : "other"}`)}{e.memo ? `: ${e.memo}` : ""}</span>
                          {m(e.amount)}
                        </li>
                      ))}
                    </ul>
                  </details>
                </>
              )}
            </div>
          ))}
          <h2 className="mb-2 mt-5 font-semibold">{t("r_sales")}</h2>
          {r.sales.length === 0 && <p className="text-sm text-muted">{t("r_nothing")}</p>}
          {r.sales.map((x, i) => (
            <div key={i} className={row}>
              <span>{x.contactId ? <Link href={`/contacts/${x.contactId}`} className="hover:text-brand">{x.name || "—"}</Link> : x.name || "—"} <span className="text-xs text-subtle">· {t("r_count")} {x.count}</span></span>
              {m(x.total)}
            </div>
          ))}
        </section>
      </div>
      <section className={card}>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">{t("jp_report")}</h2>
          <span className="text-xs text-muted">{t("jp_reportHelp")}</span>
        </div>
        {jobs.length === 0 ? (
          <p className="text-sm text-muted">{t("jp_none")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="stack w-full text-sm md:whitespace-nowrap">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="py-2 text-start font-medium">{t("col_number")}</th>
                  <th className="py-2 text-start font-medium">{t("col_customer")}</th>
                  <th className="py-2 ps-3 text-end font-medium">{t("jp_revenue")}</th>
                  <th className="py-2 ps-3 text-end font-medium">{t("jp_costs")}</th>
                  <th className="py-2 ps-3 text-end font-medium">{t("jp_profit")}</th>
                  <th className="py-2 ps-3 text-end font-medium">{t("jp_margin")}</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.id} className="border-t border-line-soft">
                    <td className="stack-main py-2"><Link href={`/finance/docs/${j.id}`} dir="ltr" className="text-brand underline">{j.number}</Link></td>
                    <td data-label={t("col_customer")} className="py-2">{j.customer}</td>
                    <td data-label={t("jp_revenue")} className="py-2 ps-3 text-end">{m(j.revenue)}</td>
                    <td data-label={t("jp_costs")} className="py-2 ps-3 text-end">{j.expenses ? m(j.costs) : <span className="text-subtle">—</span>}</td>
                    <td data-label={t("jp_profit")} className={`py-2 ps-3 text-end ${j.profit < 0 ? "text-red-700" : ""}`}>{m(j.profit, true)}</td>
                    <td data-label={t("jp_margin")} dir="ltr" className="py-2 pe-3 text-end tabular-nums">{j.margin === null ? "—" : `${j.margin}%`}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-line font-semibold">
                  <td className="py-2" colSpan={2}>{t("total")}</td>
                  <td data-label={t("jp_revenue")} className="py-2 ps-3 text-end">{m(jt.revenue)}</td>
                  <td data-label={t("jp_costs")} className="py-2 ps-3 text-end">{m(jt.costs)}</td>
                  <td data-label={t("jp_profit")} className="py-2 ps-3 text-end">{m(jt.revenue - jt.costs, true)}</td>
                  <td data-label={t("jp_margin")} dir="ltr" className="py-2 pe-3 text-end tabular-nums">{jt.revenue > 0 ? `${Math.round(((jt.revenue - jt.costs) / jt.revenue) * 1000) / 10}%` : "—"}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}