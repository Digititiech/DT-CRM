import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { docByToken } from "@/lib/finance/service";
import { DocSheet } from "@/app/(app)/finance/_ui/doc-sheet";
import { PrintButton, Respond } from "./respond";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** The customer's page for a quote, invoice or credit note: view, print/PDF, and answer a quote. */
export default async function PublicDoc({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await docByToken(token).catch(() => null);
  if (!r) notFound();
  const t = await getTranslations("finance");
  const locale = await getLocale();
  const { doc, lines, related } = r;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
  const expired = doc.kind === "quote" && (doc.status === "expired" || (doc.status === "sent" && !!doc.validUntil && doc.validUntil < today));
  const source = related.find((x) => x.id === doc.sourceDocId);
  const banner =
    doc.kind === "quote" && doc.status === "accepted" ? ["bg-emerald-50 text-emerald-900", t("pub_accepted")] :
    doc.kind === "delivery" && doc.status === "accepted" ? ["bg-emerald-50 text-emerald-900", t("pub_received")] :
    doc.kind === "delivery" && doc.status === "void" ? ["bg-red-50 text-red-900", t("pub_cancelled")] :
    doc.kind === "quote" && doc.status === "rejected" ? ["bg-gray-100 text-gray-800", t("pub_rejected")] :
    expired ? ["bg-amber-50 text-amber-900", t("pub_expired")] :
    doc.kind === "invoice" && doc.status === "void" ? ["bg-red-50 text-red-900", t("pub_cancelled")] :
    doc.kind === "invoice" && doc.status === "paid" ? ["bg-emerald-50 text-emerald-900", t("pub_paid")] : null;
  return (
    <main className="min-h-screen bg-gray-100 px-3 py-6 sm:py-10 print:bg-white print:p-0">
      <div className="mx-auto flex max-w-[820px] flex-col gap-4">
        <div className="flex items-center justify-end gap-2 print:hidden">
          <PrintButton />
        </div>
        {banner && <p role="status" className={`rounded-[14px] p-4 text-sm font-medium print:hidden ${banner[0]}`}>{banner[1]}</p>}
        <DocSheet doc={doc} lines={lines} locale={locale} sourceNumber={source?.number} design={r.design} dateFormat={r.dateFormat} assets={{ logo: `/api/d/${token}/logo`, stamp: r.design.stamp ? `/api/d/${token}/stamp?v=${encodeURIComponent(r.design.stamp.slice(-16))}` : null }} />
        {doc.kind === "quote" && doc.status === "sent" && !expired && <Respond token={token} defaultName={doc.buyer.name ?? ""} rule={r.acceptRule} kind="quote" />}
        {doc.kind === "delivery" && doc.status === "issued" && <Respond token={token} defaultName={doc.buyer.name ?? ""} rule={r.acceptRule} kind="delivery" />}
      </div>
    </main>
  );
}
