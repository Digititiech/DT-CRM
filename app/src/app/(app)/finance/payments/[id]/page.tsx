import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature, abilities } from "@/lib/guard";
import { designFor, getPayment, receiptLink } from "@/lib/finance/service";
import { baseUrl } from "@/lib/mail/password-links";
import { ReceiptSheet } from "../../_ui/receipt-sheet";
import { ReceiptActions } from "./receipt-actions";

/** One payment receipt: print, copy its link, or send it on WhatsApp. */
export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireFeature("finance");
  const a = actorOf(user);
  const r = await getPayment(a, (await params).id).catch(() => null);
  if (!r) notFound();
  const t = await getTranslations("finance");
  const locale = await getLocale();
  const { design, fin } = await designFor(a);
  const token = r.payment.publicToken;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href="/finance/payments" className="text-sm text-muted hover:text-brand">{t("tab_payments")}</Link>
        <span className="text-subtle">/</span>
        <span dir="ltr" className="font-semibold">{r.payment.number}</span>
        <Link href={`/finance/docs/${r.doc.id}`} className="text-sm text-brand underline">{t("kind_invoice")} <span dir="ltr">{r.doc.number}</span></Link>
      </div>
      <ReceiptActions paymentId={r.payment.id} link={receiptLink(baseUrl(), token)} canSend={abilities(user).can("finance", "write") && !!r.doc.contactId && !r.payment.voidedAt} />
      <ReceiptSheet payment={r.payment} doc={r.doc} receivedBy={r.receivedBy} note={fin.receiptNote} locale={locale} design={design} assets={{ logo: `/api/r/${token}/logo`, stamp: design.stamp ? `/api/r/${token}/stamp?v=${encodeURIComponent(design.stamp.slice(-16))}` : null }} />
    </div>
  );
}
