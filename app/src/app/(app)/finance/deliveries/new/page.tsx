import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature } from "@/lib/guard";
import { deliveryStatus, getDoc } from "@/lib/finance/service";
import { DeliveryForm } from "./form";

/** A new delivery note for an invoice: all that is left, or part of it. */
export default async function NewDelivery({ searchParams }: { searchParams: Promise<{ invoice?: string }> }) {
  const user = await requireFeature("finance", "write");
  const { invoice } = await searchParams;
  if (!invoice) notFound();
  const a = actorOf(user);
  const r = await getDoc(a, invoice).catch(() => null);
  if (!r || r.doc.kind !== "invoice" || r.doc.status === "draft" || r.doc.status === "void") notFound();
  const st = await deliveryStatus(a, invoice);
  const t = await getTranslations("finance");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link href={`/finance/docs/${invoice}`} className="text-muted hover:text-brand">{t("kind_invoice")} <span dir="ltr">{r.doc.number}</span></Link>
        <span className="text-subtle">/</span>
        <span className="font-semibold">{t("act_newDelivery")}</span>
      </div>
      <p className="text-sm text-gray-600">{t("dn_help")}</p>
      <DeliveryForm
        invoiceId={invoice}
        today={today}
        address={r.doc.buyer.address ?? ""}
        lines={st.lines.map((l) => ({ lineId: l.lineId, description: l.description, ordered: l.ordered, delivered: l.delivered }))}
      />
    </div>
  );
}
