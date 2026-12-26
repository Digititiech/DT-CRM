import { getTranslations } from "next-intl/server";
import { requireFeature, abilities } from "@/lib/guard";
import { FinanceTabs } from "./_ui/tabs";

export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  const user = await requireFeature("finance");
  const a = abilities(user);
  const t = await getTranslations("finance");
  const tabs = [
    { href: "/finance", label: t("tab_overview") },
    { href: "/finance/quotes", label: t("tab_quotes") },
    { href: "/finance/invoices", label: t("tab_invoices") },
    { href: "/finance/deliveries", label: t("tab_deliveries") },
    { href: "/finance/payments", label: t("tab_payments") },
    ...(a.extra("finance", "expenses") ? [{ href: "/finance/expenses", label: t("tab_expenses") }] : []),
    ...(a.extra("finance", "reports") ? [{ href: "/finance/reports", label: t("tab_reports") }] : []),
    { href: "/finance/items", label: t("tab_items") },
  ];
  return (
    <div className="flex max-w-6xl flex-col gap-4 px-4 py-6 md:px-8 print:max-w-none print:p-0">
      <div className="print:hidden">
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="text-sm text-muted">{t("help")}</p>
      </div>
      <div className="print:hidden">
        <FinanceTabs tabs={tabs} />
      </div>
      {children}
    </div>
  );
}
