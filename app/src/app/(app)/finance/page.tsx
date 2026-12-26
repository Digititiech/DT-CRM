import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { desc, eq } from "drizzle-orm";
import { actorOf } from "@/lib/auth";
import { requireFeature, abilities } from "@/lib/guard";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { financeOverview } from "@/lib/finance/service";
import { Money, StatusBadge, shownStatus } from "./_ui/bits";

/** Finance home: this month's figures, what is owed, and the latest documents. */
export default async function FinanceHome() {
  const user = await requireFeature("finance");
  const a = actorOf(user);
  const ab = abilities(user);
  const t = await getTranslations("finance");
  const fmt = await getFormatter();
  const locale = await getLocale();
  const [o, recent, configured] = await Promise.all([
    financeOverview(a),
    withActor(a, (tx) => tx.select().from(s.finDoc).orderBy(desc(s.finDoc.updatedAt)).limit(8)),
    withActor(a, async (tx) => (await tx.select({ k: s.setting.key }).from(s.setting).where(eq(s.setting.key, "settings.finance"))).length > 0),
  ]);
  const tile = (label: string, v: number, sub?: string, tone = "") => (
    <div className="flex flex-col gap-1 rounded-[14px] border border-line bg-surface p-4">
      <span className="text-sm text-muted">{label}</span>
      <Money v={v} cur={o.currency} locale={locale} className={`text-[22px] font-bold ${tone}`} />
      {sub && <span className="text-xs text-subtle">{sub}</span>}
    </div>
  );
  return (
    <div className="flex flex-col gap-5">
      {!configured && user.role === "admin" && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          {t("ov_setup")} <Link href="/settings/finance" className="font-semibold underline">{t("ov_setupLink")}</Link>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {ab.can("finance", "write") && (
          <>
            <Link href="/finance/new?kind=quote" className="flex h-10 items-center rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink">+ {t("newQuote")}</Link>
            <Link href="/finance/new?kind=invoice" className="flex h-10 items-center rounded-[10px] border border-brand px-4 text-sm font-semibold text-brand hover:bg-brand-soft">+ {t("newInvoice")}</Link>
          </>
        )}
        {ab.extra("finance", "expenses") && <Link href="/finance/expenses#new" className="flex h-10 items-center rounded-[10px] border border-line px-4 text-sm hover:bg-background">+ {t("ex_add")}</Link>}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {tile(t("ov_invoiced"), o.invoiced)}
        {tile(t("ov_received"), o.received, undefined, "text-emerald-700")}
        {ab.extra("finance", "expenses") && tile(t("ov_spent"), o.spent)}
        {tile(t("ov_open"), o.open)}
        <Link href="/finance/invoices?status=overdue" className="rounded-[14px] hover:ring-2 hover:ring-red-100">
          {tile(t("ov_overdue"), o.overdue, t("ov_overdueN", { n: o.overdueCount }), o.overdue ? "text-red-700" : "")}
        </Link>
        <Link href="/finance/quotes?status=sent" className="rounded-[14px] hover:ring-2 hover:ring-sky-100">
          {tile(t("ov_quotes"), o.quotesValue, t("ov_quotesN", { n: o.quotesOpen }))}
        </Link>
      </div>
      <section className="rounded-[14px] border border-line bg-surface">
        <h2 className="border-b border-line-soft px-4 py-3 font-semibold">{t("ov_recent")}</h2>
        {recent.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted">{t("none")}</p>
        ) : (
          <ul>
            {recent.map((d) => {
              const st = shownStatus(d, o.today);
              return (
                <li key={d.id} className="relative flex flex-wrap items-center gap-3 border-t border-line-soft px-4 py-2.5 first:border-t-0 hover:bg-background">
                  <span className="w-24 text-xs text-muted">{t(`kind_${d.kind}`)}</span>
                  <Link href={`/finance/docs/${d.id}`} dir="ltr" className="font-medium after:absolute after:inset-0">{d.number ?? t("draftNo")}</Link>
                  <span className="flex-1 truncate text-gray-700">{d.buyer.name}</span>
                  <Money v={d.total} cur={d.currency} locale={locale} />
                  <StatusBadge status={st} label={t(`st_${st}`)} />
                  <span className="hidden w-28 text-end text-xs text-subtle sm:inline">{fmt.relativeTime(d.updatedAt)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <p className="text-xs text-subtle">{t("einvoice")}</p>
    </div>
  );
}
