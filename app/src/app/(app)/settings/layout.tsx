import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { SettingsNav, type NavGroup, type NavItem } from "./settings-nav";
import { companyHas } from "@/lib/permissions/features";

/**
 * Settings shell: a searchable, grouped menu (pages and the sections inside them) + the page.
 * Company admins only.
 */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const u = await getSessionUser();
  if (u?.role !== "admin") redirect("/");
  const t = await getTranslations("settings");
  const m = await getTranslations("settings.menu");
  const item = (href: string, key: string, icon: NavItem["icon"]): NavItem => ({ href, label: m(`${key}`), desc: m(`${key}_d`), icon, keywords: m(`${key}_k`) });
  const finance = companyHas(u.companyFeatures, "finance");
  const groups: NavGroup[] = [
    {
      title: m("g_company"),
      items: [
        item("/settings", "general", "building"),
        item("/settings?tab=region", "region", "clockface"),
        item("/settings?tab=mail", "mail", "mail"),
      ],
    },
    {
      title: m("g_team"),
      items: [item("/settings/users", "users", "contacts"), item("/settings/numbers", "numbers", "phone")],
    },
    {
      title: m("g_work"),
      items: [
        item("/settings/types", "types", "work"),
        item("/settings/fields", "fields", "layers"),
        item("/contacts/lists", "lists", "list"),
        item("/settings?tab=customers", "customers", "assign"),
        item("/settings?tab=complaints", "complaints", "shield"),
        item("/settings?tab=rating", "rating", "star"),
      ],
    },
    {
      title: m("g_messages"),
      items: [
        item("/settings/templates", "templates", "chat"),
        item("/settings/forms", "forms", "forms"),
        item("/settings/automations", "automations", "automations"),
        item("/settings?tab=campaigns", "campaigns", "campaigns"),
      ],
    },
    ...(finance ? [{ title: m("g_finance"), items: [item("/settings/finance", "finance", "finance"), item("/settings/finance?tab=design", "design", "palette")] }] : []),
    {
      title: m("g_system"),
      items: [item("/settings/integrations", "integrations", "plug"), item("/settings/audit", "audit", "clock")],
    },
  ];
  return (
    <div className="flex min-h-screen min-w-0 flex-col md:flex-row">
      <SettingsNav title={t("title")} groups={groups} labels={{ search: m("search"), none: m("none"), browse: m("browse"), hint: m("hint") }} />
      <div className="min-w-0 flex-1 px-4 py-6 md:px-8">{children}</div>
    </div>
  );
}
