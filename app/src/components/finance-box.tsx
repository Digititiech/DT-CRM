import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { Actor } from "@/db/client";
import { docsFor } from "@/lib/finance/service";
import { formatMoney, toMinor } from "@/lib/finance/money";

/** Quotes and invoices for one card or customer, with buttons to start one there. */
export async function FinanceBox({ actor, contactId, workItemId, canWrite }: { actor: Actor; contactId?: string; workItemId?: string; canWrite: boolean }) {
  const t = await getTranslations("finance");
  const locale = await getLocale();
  const docs = await docsFor(actor, workItemId ? { workItemId } : { contactId });
  const qs = workItemId ? `card=${workItemId}` : `contact=${contactId}`;
  return (
    <section aria-labelledby="fin-box" className="rounded-lg border border-line bg-surface p-4">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <h2 id="fin-box" className="flex-1 font-semibold">{t("box_title")}</h2>
        {contactId && <Link href={`/finance/statement/${contactId}`} className="text-sm text-brand">{t("stm_title")}</Link>}
        {canWrite && (
          <>
            <Link href={`/finance/new?kind=quote&${qs}`} className="text-sm text-brand">+ {t("kind_quote")}</Link>
            <Link href={`/finance/new?kind=invoice&${qs}`} className="text-sm text-brand">+ {t("kind_invoice")}</Link>
          </>
        )}
      </div>
      {docs.length === 0 && <p className="text-sm text-muted">{t("box_empty")}</p>}
      <ul className="flex flex-col gap-1.5 text-sm">
        {docs.map((d) => (
          <li key={d.id} className="flex items-center gap-2">
            <span className="w-20 text-xs text-muted">{t(`kind_${d.kind}`)}</span>
            <Link href={`/finance/docs/${d.id}`} dir="ltr" className="text-brand underline">{d.number ?? t("draftNo")}</Link>
            <span className="flex-1 text-xs text-subtle">{t(`st_${d.status}`)}</span>
            <span dir="ltr" className="tabular-nums">{formatMoney(toMinor(d.total, d.currency), d.currency, locale === "ar" ? "ar" : "en")}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
