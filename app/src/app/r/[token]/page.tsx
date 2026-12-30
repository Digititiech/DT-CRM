import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { receiptByToken } from "@/lib/finance/service";
import { ReceiptSheet } from "@/app/(app)/finance/_ui/receipt-sheet";
import { PrintButton } from "@/app/d/[token]/respond";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/** The customer's page for a payment receipt: view and print/PDF. */
export default async function PublicReceipt({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await receiptByToken(token).catch(() => null);
  if (!r) notFound();
  const locale = await getLocale();
  return (
    <main className="min-h-screen bg-gray-100 px-3 py-6 sm:py-10 print:bg-white print:p-0">
      <div className="mx-auto flex max-w-[820px] flex-col gap-4">
        <div className="flex items-center justify-end gap-2 print:hidden">
          <PrintButton />
        </div>
        <ReceiptSheet payment={r.payment} doc={r.doc} receivedBy={r.receivedBy} note={r.note} locale={locale} design={r.design} dateFormat={r.dateFormat} assets={{ logo: `/api/r/${token}/logo`, stamp: r.design.stamp ? `/api/r/${token}/stamp?v=${encodeURIComponent(r.design.stamp.slice(-16))}` : null }} />
      </div>
    </main>
  );
}
