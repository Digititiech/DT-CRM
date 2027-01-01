import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature } from "@/lib/guard";
import { getDates } from "@/lib/dates-server";
import { designFor } from "@/lib/finance/service";
import { customerStatement } from "@/lib/finance/sending";
import { formatMoney } from "@/lib/finance/money";
import { formatPhone } from "@/lib/ui/phone";
import { Footer, Paper, SheetHeader, look } from "../../_ui/frame";
import { PeriodBar, periodOf } from "../../_ui/period";
import { PrintButton } from "./print-button";

/** A customer's statement: what they owed, what was invoiced and paid, and what is left. Prints as one of the company's documents. */
export default async function Statement({ params, searchParams }: { params: Promise<{ contactId: string }>; searchParams: Promise<{ from?: string; to?: string; p?: string; cur?: string }> }) {
  const user = await requireFeature("finance");
  const { contactId } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(contactId)) notFound();
  const per = sp.p || sp.from || sp.to ? periodOf(sp) : periodOf({ p: "year" });
  const a = actorOf(user);
  const st = await customerStatement(a, contactId, { from: per.from, to: per.to, currency: sp.cur });
  if (!st) notFound();
  const t = await getTranslations("finance");
  const locale = await getLocale();
  const dt = await getDates();
  const { design } = await designFor(a);
  const L = look(design);
  const m = (n: number) => formatMoney(n, st.currency, locale === "ar" ? "ar" : "en");
  const path = `/finance/statement/${contactId}`;
  const qs = new URLSearchParams({ from: per.from, to: per.to, cur: st.currency });
  const num = "px-2 py-2.5 text-end tabular-nums";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href={`/contacts/${contactId}`} className="text-sm text-brand underline">{st.contact.name || formatPhone(st.contact.phone)}</Link>
        <span className="text-subtle">/</span>
        <span className="flex-1 whitespace-nowrap font-semibold">{t("stm_title")}</span>
        <PrintButton label={t("act_print")} />
        <a href={`/api/finance/statement/${contactId}?${qs}`} className="flex h-9 items-center rounded-[10px] border border-line bg-surface px-3 text-sm hover:bg-background">{t("stm_csv")}</a>
      </div>
      <PeriodBar path={path} {...per} />
      {st.currencies.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-sm print:hidden">
          <span className="text-muted">{t("stm_oneCurrency")}</span>
          {st.currencies.map((c) => <Link key={c} href={`${path}?${new URLSearchParams({ from: per.from, to: per.to, cur: c })}`} aria-current={c === st.currency ? "true" : undefined} className={`rounded-full border px-3 py-1 ${c === st.currency ? "border-brand bg-brand-soft font-semibold text-brand" : "border-line"}`}>{c}</Link>)}
        </div>
      )}
      <Paper design={design}>
        <SheetHeader design={design} seller={st.seller} assets={{ logo: "/api/finance/asset/logo" }} title={t("stm_title")} titleEn="Statement of Account" number={`${dt.day(per.from)}  –  ${dt.day(per.to)}`} trnLabel={t("dv_trn")} />
        <section className="flex flex-col gap-0.5 py-5">
          <span className="text-xs font-semibold text-gray-500">{t("dv_to")}</span>
          <span className="text-[15px] font-semibold">{st.contact.name || "—"}</span>
          {/^\d+$/.test(st.contact.phone) && <bdi dir="ltr" className="self-start text-gray-700">{formatPhone(st.contact.phone)}</bdi>}
        </section>
        <table className="stack w-full border-collapse">
          <thead>
            <tr style={L.theadStyle} className={L.thead}>
              <th className="px-2 py-2 text-start font-medium">{t("col_date")}</th>
              <th className="px-2 py-2 text-start font-medium">{t("stm_entry")}</th>
              <th className="px-2 py-2 text-end font-medium">{t("stm_debit")}</th>
              <th className="px-2 py-2 text-end font-medium">{t("stm_credit")}</th>
              <th className="px-2 py-2 text-end font-medium">{t("stm_balance")}</th>
            </tr>
          </thead>
          <tbody>
            <tr className={`border-b ${L.rule}`}>
              <td data-label={t("col_date")} className="px-2 py-2.5">{dt.day(per.from)}</td>
              <td className="px-2 py-2.5 font-medium">{t("stm_opening")}</td>
              <td /><td />
              <td dir="ltr" data-label={t("stm_balance")} className={num}>{m(st.opening)}</td>
            </tr>
            {st.rows.map((r) => (
              <tr key={`${r.kind}-${r.number}-${r.date}`} className={`border-b align-top ${L.rule}`}>
                <td data-label={t("col_date")} className="px-2 py-2.5">{dt.day(r.date)}</td>
                <td className="px-2 py-2.5">
                  <Link href={r.href} className="text-inherit">{t(r.kind === "payment" ? "receipt" : `kind_${r.kind}`)} <bdi dir="ltr" className="font-medium">{r.number}</bdi></Link>
                  {r.ref && <span className="text-gray-500"> ({t("stm_for")} <bdi dir="ltr">{r.ref}</bdi>)</span>}
                </td>
                <td dir="ltr" data-label={r.debit ? t("stm_debit") : undefined} className={num}>{r.debit ? m(r.debit) : null}</td>
                <td dir="ltr" data-label={r.credit ? t("stm_credit") : undefined} className={num}>{r.credit ? m(r.credit) : null}</td>
                <td dir="ltr" data-label={t("stm_balance")} className={`${num} font-medium`}>{m(r.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {st.rows.length === 0 && <p className="py-6 text-center text-gray-500">{t("stm_none")}</p>}
        <dl className="ms-auto mt-5 grid w-full grid-cols-2 gap-x-6 gap-y-1.5 sm:w-80">
          <dt className="text-gray-500">{t("stm_debit")}</dt>
          <dd dir="ltr" className="text-end tabular-nums">{m(st.debit)}</dd>
          <dt className="text-gray-500">{t("stm_credit")}</dt>
          <dd dir="ltr" className="text-end tabular-nums">{m(st.credit)}</dd>
          <div style={L.totalStyle} className={`col-span-2 flex items-center justify-between gap-6 text-[15px] font-bold ${L.totalRow}`}>
            <dt>{t(st.closing < 0 ? "stm_creditBalance" : "stm_due")}</dt>
            <dd dir="ltr" className="tabular-nums">{m(Math.abs(st.closing))}</dd>
          </div>
        </dl>
        <Footer design={design} />
      </Paper>
    </div>
  );
}
