import { getFormatter, getTranslations } from "next-intl/server";
import type * as s from "@/db/schema";
import { formatMoney, toMinor } from "@/lib/finance/money";

type Doc = typeof s.finDoc.$inferSelect;
type Line = typeof s.finDocLine.$inferSelect;

/**
 * The document as the customer sees and prints it (staff page and public link).
 * A tax invoice shows the words «فاتورة ضريبية», both TRNs, VAT per line and in total.
 */
export async function DocSheet({ doc, lines, locale, sourceNumber }: { doc: Doc; lines: Line[]; locale: string; sourceNumber?: string | null }) {
  const t = await getTranslations("finance");
  const fmt = await getFormatter();
  const cur = doc.currency;
  const m = (v: string | number) => formatMoney(typeof v === "number" ? v : toMinor(v, cur), cur, locale === "ar" ? "ar" : "en");
  const date = (d: string | null) => (d ? fmt.dateTime(new Date(`${d}T12:00:00`), { dateStyle: "long" }) : "—");
  const seller = doc.seller as Record<string, string>;
  const title =
    doc.kind === "quote" ? t("kind_quote") : doc.kind === "credit_note" ? (doc.taxInvoice ? t("taxCredit") : t("kind_credit_note")) : doc.taxInvoice ? t("taxInvoice") : t("kind_invoice");
  const showTax = doc.taxInvoice;
  const paid = toMinor(doc.paidTotal, cur);
  const total = toMinor(doc.total, cur);
  return (
    <article className="relative mx-auto w-full max-w-[820px] rounded-[14px] border border-line bg-white p-6 text-[13px] text-ink shadow-sm sm:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
      {doc.status === "void" && <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center text-[96px] font-black text-red-600/10 -rotate-12">VOID</div>}
      <header className="flex flex-wrap items-start justify-between gap-6 border-b-2 border-ink pb-5">
        <div className="flex max-w-[60%] items-start gap-3">
          {seller.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/d/${doc.publicToken}/logo`} alt="" className="h-14 w-14 rounded-lg object-contain" />
          )}
          <div className="flex flex-col gap-0.5">
            <span className="text-base font-bold">{seller.name || seller.nameEn}</span>
            {seller.nameEn && seller.nameEn !== seller.name && <span className="text-xs text-gray-600"><bdi dir="ltr">{seller.nameEn}</bdi></span>}
            {seller.address && <span className="text-xs text-gray-600">{seller.address}</span>}
            {(seller.phone || seller.email) && <span className="text-xs text-gray-600"><bdi dir="ltr">{[seller.phone, seller.email].filter(Boolean).join("  ·  ")}</bdi></span>}
            {seller.trn && <span className="text-xs">{t("dv_trn")}: <b dir="ltr">{seller.trn}</b></span>}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 text-end">
          <span className="text-2xl font-black tracking-tight">{title}</span>
          {doc.taxInvoice && doc.kind !== "quote" && <span dir="ltr" className="text-xs text-gray-500">{doc.kind === "credit_note" ? "Tax Credit Note" : "Tax Invoice"}</span>}
          <span dir="ltr" className="text-base font-semibold">{doc.number ?? t("draftNo")}</span>
        </div>
      </header>

      <section className="grid gap-6 py-5 sm:grid-cols-2">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs font-semibold text-gray-500">{t("dv_to")}</span>
          <span className="text-[15px] font-semibold">{doc.buyer.name || "—"}</span>
          {doc.buyer.address && <span className="text-gray-700">{doc.buyer.address}</span>}
          {doc.buyer.phone && <span className="text-gray-700"><bdi dir="ltr">+{doc.buyer.phone}</bdi></span>}
          {doc.buyer.email && <span className="text-gray-700"><bdi dir="ltr">{doc.buyer.email}</bdi></span>}
          {doc.buyer.trn && <span>{t("dv_trn")}: <b dir="ltr">{doc.buyer.trn}</b></span>}
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 sm:justify-self-end">
          <dt className="text-gray-500">{t("dv_issue")}</dt>
          <dd className="font-medium">{date(doc.issueDate)}</dd>
          {doc.kind === "invoice" && (
            <>
              <dt className="text-gray-500">{t("dv_due")}</dt>
              <dd className="font-medium">{date(doc.dueDate)}</dd>
            </>
          )}
          {doc.kind === "quote" && (
            <>
              <dt className="text-gray-500">{t("dv_valid")}</dt>
              <dd className="font-medium">{date(doc.validUntil)}</dd>
            </>
          )}
          {sourceNumber && (
            <>
              <dt className="text-gray-500">{doc.kind === "credit_note" ? t("dv_ofInvoice") : t("dv_fromQuote")}</dt>
              <dd dir="ltr" className="text-start font-medium">{sourceNumber}</dd>
            </>
          )}
        </dl>
      </section>

      <table className="w-full border-collapse">
        <thead>
          <tr className="border-y border-gray-300 bg-gray-50 text-xs text-gray-600">
            <th className="w-8 px-2 py-2 text-start font-medium">#</th>
            <th className="px-2 py-2 text-start font-medium">{t("ed_desc")}</th>
            <th className="px-2 py-2 text-end font-medium">{t("ed_qty")}</th>
            <th className="px-2 py-2 text-end font-medium">{t("ed_price")}</th>
            {lines.some((l) => Number(l.discountPct) > 0) && <th className="px-2 py-2 text-end font-medium">{t("ed_disc")}</th>}
            {showTax && <th className="px-2 py-2 text-end font-medium">{t("ed_tax")}</th>}
            {showTax && <th className="px-2 py-2 text-end font-medium">{t("vat")}</th>}
            <th className="px-2 py-2 text-end font-medium">{t(showTax ? "ed_lineTotalVat" : "ed_lineTotal")}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={l.id} className="border-b border-gray-200 align-top">
              <td className="px-2 py-2.5 text-gray-500">{i + 1}</td>
              <td className="whitespace-pre-wrap px-2 py-2.5">{l.description}</td>
              <td dir="ltr" className="px-2 py-2.5 text-end tabular-nums">{Number(l.qty)}</td>
              <td dir="ltr" className="px-2 py-2.5 text-end tabular-nums">{m(l.unitPrice)}</td>
              {lines.some((x) => Number(x.discountPct) > 0) && <td dir="ltr" className="px-2 py-2.5 text-end tabular-nums">{Number(l.discountPct) ? `${Number(l.discountPct)}%` : "—"}</td>}
              {showTax && <td dir="ltr" className="px-2 py-2.5 text-end tabular-nums">{Number(l.taxRate)}%</td>}
              {showTax && <td dir="ltr" className="px-2 py-2.5 text-end tabular-nums">{m(l.tax)}</td>}
              <td dir="ltr" className="px-2 py-2.5 text-end font-medium tabular-nums">{m(toMinor(l.net, cur) + (showTax ? toMinor(l.tax, cur) : 0))}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="flex flex-wrap justify-between gap-6 pt-5">
        <div className="flex max-w-md flex-col gap-3 text-xs text-gray-700">
          {doc.notes && <p className="whitespace-pre-wrap">{doc.notes}</p>}
          {seller.bank && doc.kind === "invoice" && (
            <div>
              <span className="font-semibold">{t("dv_bank")}</span>
              <p dir="auto" className="whitespace-pre-wrap">{seller.bank}</p>
            </div>
          )}
          {doc.terms && (
            <div>
              <span className="font-semibold">{t("ed_terms")}</span>
              <p className="whitespace-pre-wrap">{doc.terms}</p>
            </div>
          )}
          {doc.voidReason && <p className="text-red-700">{t("dv_reason")}: {doc.voidReason}</p>}
        </div>
        <dl className="ms-auto grid min-w-64 grid-cols-2 gap-x-6 gap-y-1.5">
          <dt className="text-gray-500">{t("subtotal")}</dt>
          <dd dir="ltr" className="text-end tabular-nums">{m(doc.subtotal)}</dd>
          {toMinor(doc.discountTotal, cur) > 0 && (
            <>
              <dt className="text-gray-500">{t("discount")}</dt>
              <dd dir="ltr" className="text-end tabular-nums">-{m(doc.discountTotal)}</dd>
            </>
          )}
          {showTax && (
            <>
              <dt className="text-gray-500">{t("net")}</dt>
              <dd dir="ltr" className="text-end tabular-nums">{m(toMinor(doc.subtotal, cur) - toMinor(doc.discountTotal, cur))}</dd>
              <dt className="text-gray-500">{t("vat")}</dt>
              <dd dir="ltr" className="text-end tabular-nums">{m(doc.taxTotal)}</dd>
            </>
          )}
          <dt className="border-t-2 border-ink pt-2 text-[15px] font-bold">{t("total")}</dt>
          <dd dir="ltr" className="border-t-2 border-ink pt-2 text-end text-[15px] font-bold tabular-nums">{m(doc.total)}</dd>
          {doc.kind === "invoice" && paid > 0 && (
            <>
              <dt className="text-gray-500">{t("paid")}</dt>
              <dd dir="ltr" className="text-end tabular-nums">{m(paid)}</dd>
              <dt className="font-semibold">{t("balance")}</dt>
              <dd dir="ltr" className="text-end font-semibold tabular-nums">{m(total - paid)}</dd>
            </>
          )}
        </dl>
      </section>
    </article>
  );
}
