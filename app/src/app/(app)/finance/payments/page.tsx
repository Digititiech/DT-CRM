import { getDates } from "@/lib/dates-server";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature } from "@/lib/guard";
import { listPayments } from "@/lib/finance/service";
import { toMinor } from "@/lib/finance/money";
import { getCompanySettings } from "@/lib/settings/company";
import { withActor } from "@/db/client";
import { Money } from "../_ui/bits";
import { PeriodBar, periodOf } from "../_ui/period";

/** Money received, by date, with the invoice it paid. */
export default async function Payments({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; p?: string }> }) {
  const user = await requireFeature("finance");
  const a = actorOf(user);
  const t = await getTranslations("finance");
  const dt = await getDates();
  const locale = await getLocale();
  const per = periodOf(await searchParams);
  const rows = await listPayments(a, per);
  const cur = (await withActor(a, (tx) => getCompanySettings(tx))).region.currency;
  const total = rows.filter((r) => !r.p.voidedAt).reduce((s, r) => s + toMinor(r.p.amount, cur), 0);
  return (
    <div className="flex flex-col gap-4">
      <PeriodBar path="/finance/payments" {...per} />
      <p className="text-sm">{t("ov_received")}: <Money v={total} cur={cur} locale={locale} className="font-bold" /></p>
      {rows.length === 0 ? (
        <p className="rounded-[14px] border border-dashed border-line p-8 text-center text-sm text-muted">{t("pay_none")}</p>
      ) : (
        <div className="overflow-x-auto rounded-[14px] border border-line bg-surface">
          <table className="stack w-full text-sm">
            <thead className="bg-background text-xs text-muted">
              <tr>
                <th className="px-3 py-2.5 text-start font-medium">{t("receipt")}</th>
                <th className="px-3 py-2.5 text-start font-medium">{t("pay_date")}</th>
                <th className="px-3 py-2.5 text-start font-medium">{t("pay_invoice")}</th>
                <th className="px-3 py-2.5 text-start font-medium">{t("col_customer")}</th>
                <th className="px-3 py-2.5 text-start font-medium">{t("pay_method")}</th>
                <th className="px-3 py-2.5 text-start font-medium">{t("pay_account")}</th>
                <th className="px-3 py-2.5 text-end font-medium">{t("pay_amount")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ p, number, buyer, account, accountEn }) => (
                <tr key={p.id} className={`relative border-t border-line-soft hover:bg-background ${p.voidedAt ? "opacity-50" : ""}`}>
                  <td className="stack-main px-3 py-2.5"><Link href={`/finance/payments/${p.id}`} dir="ltr" className="font-medium after:absolute after:inset-0">{p.number ?? "—"}</Link></td>
                  <td data-label={t("pay_date")} className="px-3 py-2.5">{dt.day(p.date)}</td>
                  <td data-label={t("pay_invoice")} className="px-3 py-2.5"><Link href={`/finance/docs/${p.docId}`} dir="ltr" className="relative z-10 text-brand underline">{number}</Link></td>
                  <td data-label={t("col_customer")} className="px-3 py-2.5">{buyer.name}</td>
                  <td data-label={t("pay_method")} className="px-3 py-2.5">{t(`m_${p.method}`)}{p.reference ? <span className="text-subtle"> · {p.reference}</span> : null}</td>
                  <td data-label={t("pay_account")} className="px-3 py-2.5 text-gray-600">{locale === "ar" ? account : accountEn}</td>
                  <td data-label={t("pay_amount")} className="px-3 py-2.5 text-end"><Money v={p.amount} cur={cur} locale={locale} className={p.voidedAt ? "line-through" : "font-semibold"} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
