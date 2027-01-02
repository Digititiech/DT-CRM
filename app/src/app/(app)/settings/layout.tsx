import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { SettingsNav, type NavGroup, type NavItem } from "./settings-nav";
import { companyHas } from "@/lib/permissions/features";
import { abilities } from "@/lib/guard";
import { emailAllowed } from "@/lib/email/service";

/**
 * Settings shell: a searchable, grouped menu (pages and the sections inside them) + the page.
 * Company admins only.
 */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const u = await getSessionUser();
  if (u?.role !== "admin") redirect("/?denied=settings");
  const t = await getTranslations("settings");
  const m = await getTranslations("settings.menu");
  const FEATURE: Record<string, string> = { general: "company", region: "company", mail: "company", customers: "company", complaints: "company", rating: "company", campaigns: "company", audit: "company", privacy: "users", users: "users", numbers: "numbers", types: "pipelines_setup", fields: "pipelines_setup", lists: "tags", templates: "templates", forms: "forms", automations: "automations", flows: "flows", finance: "finance", design: "finance", integrations: "api", meta: "meta", email: "numbers" };
  const ab = abilities(u);
  const featureOf = new Map<string, string>();
  const item = (href: string, key: string, icon: NavItem["icon"]): NavItem => {
    featureOf.set(href, FEATURE[key] ?? "users");
    return { href, label: m(`${key}`), desc: m(`${key}_d`), icon, keywords: m(`${key}_k`) };
  };
  const finance = companyHas(u.companyFeatures, "finance");
  const email = u.companyId ? await emailAllowed(u.companyId) : false; // platform CRM only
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
      items: [item("/settings/users", "users", "contacts"), item("/settings/privacy", "privacy", "shield"), item("/settings/numbers", "numbers", "phone"), ...(companyHas(u.companyFeatures, "meta") ? [item("/settings/integrations/meta", "meta", "chat")] : []), ...(email ? [item("/settings/email", "email", "mail")] : [])],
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
        ...(companyHas(u.companyFeatures, "flows") ? [item("/settings/flows", "flows", "merge")] : []),
        item("/settings?tab=campaigns", "campaigns", "campaigns"),
      ],
    },
    ...(finance ? [{ title: m("g_finance"), items: [item("/settings/finance", "finance", "finance"), item("/settings/finance?tab=design", "design", "palette")] }] : []),
    {
      title: m("g_system"),
      items: [item("/settings/integrations", "integrations", "plug"), item("/settings/audit", "audit", "clock")],
    },
  ];
  // Only what this admin's own permissions open (an admin can be limited like an employee).
  const visible = groups.map((g) => ({ ...g, items: g.items.filter((i) => ab.can(featureOf.get(i.href) ?? "users")) })).filter((g) => g.items.length);
  return (
    <div className="flex min-h-screen min-w-0 flex-col md:flex-row">
      <SettingsNav title={t("title")} groups={visible} labels={{ search: m("search"), none: m("none"), browse: m("browse"), hint: m("hint") }} />
      <div className="min-w-0 flex-1 px-4 py-6 md:px-8">{children}</div>
    </div>
  );
}
