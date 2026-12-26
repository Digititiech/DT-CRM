import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature, abilities } from "@/lib/guard";
import { financeReport } from "@/lib/finance/reports";
import { Money } from "../_ui/bits";
import { PeriodBar, periodOf } from "../_ui/period";

/** Profit & loss, VAT, receivables aging, cash balances and top customers — all from the journal. */
export default async function FinanceReports({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; p?: string }> }) {
  const user = await requireFeature("finance");
  if (!abilities(user).extra("finance", "reports")) redirect("/finance");
  const t = await getTranslations("finance");
  const locale = await getLocale();
  const per = periodOf(await searchParams);
  const r = await financeReport(actorOf(user), per);
  const cur = r.currency;
  const m = (v: number, b?: boolean) => <Money v={v} cur={cur} locale={locale} className={b ? "font-bold" : ""} />;
  const name = (x: { nameAr: string; nameEn: string }) => (locale === "ar" ? x.nameAr : x.nameEn);
  const card = "rounded-[14px] border border-line bg-surface p-4";
  const row = "flex items-center justify-between gap-3 border-t border-line-soft py-2 first:border-t-0";
  const asAt = t("r_asAt", { d: per.to });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <PeriodBar path="/finance/reports" {...per} />
        <span className="flex-1" />
        <a href={`/api/finance/report?from=${per.from}&to=${per.to}`} className="flex h-9 items-center rounded-[10px] border border-line px-3 text-sm hover:bg-background print:hidden">{t("r_export")}</a>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={card}>
          <h2 className="mb-2 font-semibold">{t("r_pl")}</h2>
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
          <h2 className="mb-2 font-semibold">{t("r_vat")}</h2>
          <div className={row}><span>{t("r_vatOut")}</span>{m(r.vat.output)}</div>
          <div className={row}><span>{t("r_vatIn")}</span>{m(r.vat.input)}</div>
          <div className={`${row} border-t-2 border-ink pt-3`}><span className="font-bold">{r.vat.due >= 0 ? t("r_vatDue") : t("r_vatRefund")}</span>{m(Math.abs(r.vat.due), true)}</div>
          <p className="mt-2 text-xs text-subtle">{t("r_vatNote")}</p>
        </section>
        <section className={card}>
          <h2 className="font-semibold">{t("r_aging")}</h2>
          <p className="mb-2 text-xs text-subtle">{asAt}</p>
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
          <p className="mb-2 text-xs text-subtle">{asAt}</p>
          {r.cash.map((x) => <div key={x.id} className={row}><span>{name(x)}</span>{m(x.balance)}</div>)}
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
    </div>
  );
}
