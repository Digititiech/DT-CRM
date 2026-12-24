import { getLocale, getTranslations } from "next-intl/server";
import { actorOf, requireUser } from "@/lib/auth";
import { abilities } from "@/lib/guard";
import { exitCompanyAction } from "@/app/platform/actions";
import { setLocale } from "@/lib/locale-actions";
import { unreadCount } from "@/lib/work/service";
import { myOpenCounts } from "@/lib/tasks/service";
import { Rail, type RailItem } from "@/components/shell/rail";
import { Icon } from "@/components/icons";

/** App shell from the approved design: icon rail, platform banner, content. Items follow the user's permissions. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const t = await getTranslations("nav");
  const tp = await getTranslations("platform");
  const locale = await getLocale();
  const a = abilities(user);
  const [unread, tasks] = await Promise.all([unreadCount(actorOf(user)), a.can("tasks") ? myOpenCounts(actorOf(user)) : null]);
  const all: (RailItem & { show: boolean })[] = [
    { href: "/", label: t("home"), icon: "home", show: true },
    { href: "/inbox", label: t("inbox"), icon: "inbox", show: a.can("inbox") },
    { href: "/work", label: t("work"), icon: "work", show: a.can("work") },
    { href: "/contacts", label: t("contacts"), icon: "contacts", show: a.can("contacts") },
    { href: "/tasks", label: t("tasks"), icon: "tasks", badge: tasks?.late || undefined, show: a.can("tasks") },
    { href: "/assign", label: t("assign"), icon: "assign", show: a.can("assignment", "write") },
    { href: "/automations", label: t("automations"), icon: "automations", show: a.can("automations") && user.role !== "agent" },
    { href: "/campaigns", label: t("campaigns"), icon: "campaigns", show: a.can("campaigns") && user.role !== "agent" },
    { href: "/reports", label: t("reports"), icon: "reports", show: a.can("reports") && user.role !== "agent" },
    { href: "/notifications", label: t("notifications"), icon: "bell", badge: unread, show: true },
  ];
  const items: RailItem[] = all.filter((i) => i.show).map((i) => ({ href: i.href, label: i.label, icon: i.icon, badge: i.badge }));
  const settings: RailItem | undefined = user.role === "admin" ? { href: "/settings", label: t("settings"), icon: "settings" } : undefined;
  return (
    <>
      {user.actingAsPlatform && (
        <div role="status" className="flex items-center gap-3 bg-orange-900 px-5 py-2 text-sm text-white">
          <Icon name="shield" size={18} />
          <span className="flex-1">{tp("banner", { company: user.companyName ?? "" })}</span>
          <form action={exitCompanyAction}>
            <button className="rounded-md bg-white px-3 py-1 font-semibold text-orange-900">{tp("exit")}</button>
          </form>
        </div>
      )}
      <div className="flex min-h-screen">
        <Rail
          items={items}
          settings={settings}
          user={{ name: user.name, company: user.companyName, platform: !!user.platformRole }}
          labels={{ signOut: t("signOut"), language: t("language"), platform: tp("title"), account: t("account"), more: t("more") }}
          localeToggle={
            <form action={setLocale}>
              <input type="hidden" name="locale" value={locale === "en" ? "ar" : "en"} />
              <button className="w-full rounded-md px-3 py-1.5 text-start hover:bg-background">{t("language")}</button>
            </form>
          }
        />
        <main className="min-w-0 flex-1 pb-16 md:pb-0">{children}</main>
      </div>
    </>
  );
}
