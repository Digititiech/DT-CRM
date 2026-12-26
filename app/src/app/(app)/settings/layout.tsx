import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { SettingsNav } from "./settings-nav";
import { companyHas } from "@/lib/permissions/features";

/** Settings shell from the design: grouped side menu + page. Company admins only. */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const u = await getSessionUser();
  if (u?.role !== "admin") redirect("/");
  const t = await getTranslations("settings");
  const groups = [
    { title: t("groupCompany"), links: [{ href: "/settings", label: t("navGeneral") }, { href: "/settings/users", label: t("navUsers") }, { href: "/settings/numbers", label: t("navNumbers") }, ...(companyHas(u.companyFeatures, "finance") ? [{ href: "/settings/finance", label: t("navFinance") }] : []), { href: "/settings/integrations", label: t("navIntegrations") }, { href: "/settings/audit", label: t("navAudit") }] },
    { title: t("groupWork"), links: [{ href: "/settings/types", label: t("navTypes") }, { href: "/settings/fields", label: t("navFields") }, { href: "/settings/templates", label: t("navTemplates") }, { href: "/settings/forms", label: t("navForms") }, { href: "/settings/automations", label: t("navAutomations") }, { href: "/contacts/lists", label: t("navLists") }] },
  ];
  return (
    <div className="flex min-h-screen min-w-0 flex-col md:flex-row">
      <SettingsNav title={t("title")} groups={groups} />
      <div className="min-w-0 flex-1 px-4 py-6 md:px-8">{children}</div>
    </div>
  );
}
