import type { DateFormat } from "@/lib/dates";
import { getDates } from "@/lib/dates-server";
import { getTranslations } from "next-intl/server";
import type * as s from "@/db/schema";
import { formatMoney, toMinor } from "@/lib/finance/money";
import type { Design } from "@/lib/finance/design";
import { Footer, Paper, SheetHeader, Signatures, look, type SheetAssets } from "./frame";

type Doc = typeof s.finDoc.$inferSelect;
type Line = typeof s.finDocLine.$inferSelect;

/**
 * The document as the customer sees and prints it (staff page and public link).
 * A tax invoice shows the words «فاتورة ضريبية», both TRNs, VAT per line and in total.
 */
export async function DocSheet({ doc, lines, locale, sourceNumber, design, assets, dateFormat }: { doc: Doc; lines: Line[]; locale: string; sourceNumber?: string | null; design: Design; assets: SheetAssets; dateFormat?: DateFormat }) {
  const t = await getTranslations("finance");
  const dt = await getDates(dateFormat);
  const cur = doc.currency;
  const m = (v: string | number) => formatMoney(typeof v === "number" ? v : toMinor(v, cur), cur, locale === "ar" ? "ar" : "en");
  const date = (d: string | null) => (d ? dt.day(d) : doc.status === "draft" ? t("dv_atIssue") : "—");
  const seller = doc.seller as Record<string, string>;
  const L = look(design);
  const isDelivery = doc.kind === "delivery";
  const title =
    doc.kind === "quote" ? t("kind_quote") : isDelivery ? t("kind_delivery") : doc.kind === "credit_note" ? (doc.taxInvoice ? t("taxCredit") : t("kind_credit_note")) : doc.taxInvoice ? t("taxInvoice") : t("kind_invoice");
  const titleEn =
    doc.kind === "quote" ? "Quotation" : isDelivery ? "Delivery Note" : doc.kind === "credit_note" ? (doc.taxInvoice ? "Tax Credit Note" : "Credit Note") : doc.taxInvoice ? "Tax Invoice" : "Invoice";
  const acceptance =
    doc.acceptedAt && (doc.kind === "quote" || isDelivery)
      ? { method: doc.acceptedMethod, name: doc.acceptedBy === "staff" ? null : doc.acceptedBy, at: dt.at(doc.acceptedAt), signature: doc.acceptedSignature }
      : null;
  const sigLabels = {
    company: t("sig_company"),
    customer: isDelivery ? t("sig_receiver") : doc.kind === "quote" ? t("sig_customerQuote") : t("sig_customer"),
    bySignature: isDelivery ? t("acc_sigDelivery") : t("acc_sigQuote"),
    byLink: isDelivery ? t("acc_linkDelivery") : t("acc_linkQuote"),
    byStaff: isDelivery ? t("acc_staffDelivery") : t("acc_staffQuote"),
    name: t("acc_name"),
    at: t("acc_at"),
  };
  const num = design.showLineNumbers;
  const showTax = doc.taxInvoice;
  const anyOff = lines.some((l) => Number(l.discountPct) > 0 || Number(l.discountAmount) > 0);
  // With a discount on the whole document, tax is worked out after it: each line shows its price, tax stays in the totals.
  const docOff = toMinor(doc.docDiscount, cur);
  const lineOff = toMinor(doc.discountTotal, cur) - docOff;
  const lineTax = showTax && !docOff;
  const paid = toMinor(doc.paidTotal, cur);
  const total = toMinor(doc.total, cur);
  return (
    <Paper design={design} void={doc.status === "void"} voidMark={t("voidMark")}>
      <SheetHeader design={design} seller={seller} assets={assets} title={title} titleEn={titleEn} number={doc.number ?? t("draftNo")} trnLabel={t("dv_trn")} />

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
          <dt className="text-gray-500">{isDelivery ? t("dv_deliveryDate") : t("dv_issue")}</dt>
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
              <dt className="text-gray-500">{doc.kind === "credit_note" || isDelivery ? t("dv_ofInvoice") : t("dv_fromQuote")}</dt>
              <dd dir="ltr" className="text-start font-medium">{sourceNumber}</dd>
            </>
          )}
        </dl>
      </section>

      {isDelivery ? (
        <table className="stack w-full border-collapse">
          <thead>
            <tr style={L.theadStyle} className={L.thead}>
              {num && <th className="w-8 px-2 py-2 text-start font-medium">#</th>}
              <th className="px-2 py-2 text-start font-medium">{t("ed_desc")}</th>
              <th className="w-36 px-2 py-2 text-end font-medium">{t("dn_qty")}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.id} className={`border-b align-top ${L.rule}`}>
                {num && <td className="stack-pick px-2 py-2.5 text-gray-500">{i + 1}</td>}
                <td className="stack-main whitespace-pre-wrap px-2 py-2.5 max-md:font-semibold">{l.description}</td>
                <td dir="ltr" data-label={t("dn_qty")} className="px-2 py-2.5 text-end font-medium tabular-nums">{Number(l.qty)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
      <table className="stack w-full border-collapse">
          <thead>
            <tr style={L.theadStyle} className={L.thead}>
              {num && <th className="w-8 px-2 py-2 text-start font-medium">#</th>}
              <th className="px-2 py-2 text-start font-medium">{t("ed_desc")}</th>
              <th className="px-2 py-2 text-end font-medium">{t("ed_qty")}</th>
              <th className="px-2 py-2 text-end font-medium">{t("ed_price")}</th>
              {anyOff && <th className="px-2 py-2 text-end font-medium">{t("ed_disc")}</th>}
              {showTax && <th className="px-2 py-2 text-end font-medium">{t("ed_tax")}</th>}
              {lineTax && <th className="px-2 py-2 text-end font-medium">{t("vat")}</th>}
              <th className="px-2 py-2 text-end font-medium">{t(lineTax ? "ed_lineTotalVat" : "ed_lineTotal")}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={l.id} className={`border-b align-top ${L.rule}`}>
                {num && <td className="stack-pick px-2 py-2.5 text-gray-500">{i + 1}</td>}
                <td className="stack-main whitespace-pre-wrap px-2 py-2.5 max-md:font-semibold">{l.description}</td>
                <td dir="ltr" data-label={t("ed_qty")} className="px-2 py-2.5 text-end tabular-nums">{Number(l.qty)}</td>
                <td dir="ltr" data-label={t("ed_price")} className="px-2 py-2.5 text-end tabular-nums">{m(l.unitPrice)}</td>
                {anyOff && <td dir="ltr" data-label={t("ed_disc")} className="px-2 py-2.5 text-end tabular-nums">{Number(l.discountAmount) ? m(l.discountAmount) : Number(l.discountPct) ? `${Number(l.discountPct)}%` : "—"}</td>}
                {showTax && <td dir="ltr" data-label={t("ed_tax")} className="px-2 py-2.5 text-end tabular-nums">{Number(l.taxRate)}%</td>}
                {lineTax && <td dir="ltr" data-label={t("vat")} className="px-2 py-2.5 text-end tabular-nums">{m(l.tax)}</td>}
                <td dir="ltr" data-label={t(lineTax ? "ed_lineTotalVat" : "ed_lineTotal")} className="px-2 py-2.5 text-end font-medium tabular-nums">{m(toMinor(l.net, cur) + (lineTax ? toMinor(l.tax, cur) : 0))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <section className="flex flex-wrap justify-between gap-6 pt-5">
        <div className="flex max-w-md flex-col gap-3 text-xs text-gray-700">
          {doc.notes && <p className="whitespace-pre-wrap">{doc.notes}</p>}
          {design.showBank && seller.bank && doc.kind === "invoice" && (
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
        {!isDelivery && <dl className="ms-auto grid w-full grid-cols-2 gap-x-6 sm:w-auto sm:min-w-64 gap-y-1.5">
          <dt className="text-gray-500">{t("subtotal")}</dt>
          <dd dir="ltr" className="text-end tabular-nums">{m(doc.subtotal)}</dd>
          {lineOff > 0 && (
            <>
              <dt className="text-gray-500">{t(docOff ? "dc_lines" : "discount")}</dt>
              <dd dir="ltr" className="text-end tabular-nums">-{m(lineOff)}</dd>
            </>
          )}
          {docOff > 0 && (
            <>
              <dt className="text-gray-500">{t(lineOff ? "dc_doc" : "discount")}{doc.discountKind === "pct" ? <> <bdi dir="ltr">{Number(doc.discountValue)}%</bdi></> : null}</dt>
              <dd dir="ltr" className="text-end tabular-nums">-{m(docOff)}</dd>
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
          <div style={L.totalStyle} className={`col-span-2 flex items-center justify-between gap-6 text-[15px] font-bold ${L.totalRow}`}>
            <dt>{t("total")}</dt>
            <dd dir="ltr" className="tabular-nums">{m(doc.total)}</dd>
          </div>
          {doc.kind === "invoice" && paid > 0 && (
            <>
              <dt className="text-gray-500">{t("paid")}</dt>
              <dd dir="ltr" className="text-end tabular-nums">{m(paid)}</dd>
              <dt className="font-semibold">{t("balance")}</dt>
              <dd dir="ltr" className="text-end font-semibold tabular-nums">{m(total - paid)}</dd>
            </>
          )}
        </dl>}
      </section>
      <Signatures design={design} assets={assets} labels={sigLabels} acceptance={acceptance} always={doc.kind === "quote" || isDelivery} />
      <Footer design={design} />
    </Paper>
  );
}
