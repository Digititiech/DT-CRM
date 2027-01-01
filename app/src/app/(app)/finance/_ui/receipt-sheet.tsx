import type { DateFormat } from "@/lib/dates";
import { getDates } from "@/lib/dates-server";
import { getTranslations } from "next-intl/server";
import type * as s from "@/db/schema";
import { formatMoney, toMinor } from "@/lib/finance/money";
import type { Design } from "@/lib/finance/design";
import { Footer, Paper, SheetHeader, Signatures, look, type SheetAssets } from "./frame";

type Payment = typeof s.finPayment.$inferSelect;
type Doc = typeof s.finDoc.$inferSelect;

/** A payment receipt as the customer sees and prints it. */
export async function ReceiptSheet({ payment, doc, receivedBy, note, locale, design, assets, dateFormat }: { payment: Payment; doc: Doc; receivedBy: string | null; note: string; locale: string; design: Design; assets: SheetAssets; dateFormat?: DateFormat }) {
  const t = await getTranslations("finance");
  const dt = await getDates(dateFormat);
  const L = look(design);
  const cur = doc.currency;
  const m = (v: string | number) => formatMoney(typeof v === "number" ? v : toMinor(v, cur), cur, locale === "ar" ? "ar" : "en");
  const seller = doc.seller as Record<string, string>;
  const balance = toMinor(doc.total, cur) - toMinor(doc.paidTotal, cur);
  const row = (k: string, v: React.ReactNode) => (
    <div className={`flex justify-between gap-4 border-b py-2 ${L.rule}`}>
      <dt className="text-gray-500">{k}</dt>
      <dd className="text-end font-medium">{v}</dd>
    </div>
  );
  return (
    <Paper design={design} void={!!payment.voidedAt} voidMark={t("voidMark")}>
      <SheetHeader design={design} seller={seller} assets={assets} title={t("receiptTitle")} titleEn="Payment Receipt" number={payment.number ?? "—"} trnLabel={t("dv_trn")} />
      <section className="flex flex-col gap-6 py-6">
        <div style={L.totalStyle} className={`flex flex-wrap items-center justify-between gap-4 text-lg font-bold ${L.totalRow}`}>
          <span>{t("rc_amount")}</span>
          <span dir="ltr" className="tabular-nums">{m(payment.amount)}</span>
        </div>
        <dl className="grid gap-x-10 sm:grid-cols-2">
          {row(t("rc_from"), doc.buyer.name || "—")}
          {row(t("rc_date"), dt.day(payment.date))}
          {row(t("pay_method"), t(`m_${payment.method}`))}
          {payment.reference ? row(t("pay_ref"), <bdi dir="ltr">{payment.reference}</bdi>) : row(t("pay_ref"), "—")}
          {row(t("rc_for"), <bdi dir="ltr">{doc.number}</bdi>)}
          {row(t("rc_invoiceTotal"), <bdi dir="ltr">{m(doc.total)}</bdi>)}
          {row(t("paid"), <bdi dir="ltr">{m(doc.paidTotal)}</bdi>)}
          {row(t("balance"), <bdi dir="ltr">{m(balance)}</bdi>)}
        </dl>
        {payment.note && <p className="whitespace-pre-wrap text-xs text-gray-700">{payment.note}</p>}
        {note && <p className="whitespace-pre-wrap text-xs text-gray-700">{note}</p>}
        {payment.voidedAt && <p className="text-red-700">{t("dv_reason")}: {payment.voidReason}</p>}
      </section>
      <Signatures
        design={design}
        assets={assets}
        acceptance={null}
        labels={{ company: receivedBy ? `${t("rc_receivedBy")}: ${receivedBy}` : t("sig_company"), customer: t("sig_payer"), byLink: "", byStaff: "", bySignature: "", name: "", at: "" }}
      />
      <Footer design={design} />
    </Paper>
  );
}
