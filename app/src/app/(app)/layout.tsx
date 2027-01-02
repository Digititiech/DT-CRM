import { getDates } from "@/lib/dates-server";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf, requireUser } from "@/lib/auth";
import { abilities } from "@/lib/guard";
import { exitCompanyAction } from "@/app/platform/actions";
import { setLocale } from "@/lib/locale-actions";
import { unreadCount } from "@/lib/work/service";
import { myOpenCounts } from "@/lib/tasks/service";
import { Rail, type RailItem } from "@/components/shell/rail";
import { Icon } from "@/components/icons";
import { OutboxHost } from "@/components/outbox-host";
import { VisibleHeight } from "@/components/visible-height";
import { CompanySwitcher, CompanyWatch } from "@/components/shell/company-switcher";
import { TopBar } from "@/components/shell/top-bar";
import { SearchDialog } from "@/components/shell/search-box";
import { DeniedNotice } from "@/components/shell/denied-notice";
import { SyncBanner } from "@/components/shell/sync-banner";
import { numbersInTrouble } from "@/lib/inbox/number-summary";
import { activeAnnouncement, getPlatformConfig } from "@/lib/platform/config";

/** App shell from the approved design: icon rail, platform banner, content. Items follow the user's permissions. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const t = await getTranslations("nav");
  const tp = await getTranslations("platform");
  const locale = await getLocale();
  const companies = { list: user.companies, current: user.companyId, label: t("switchCompany") };
  const a = abilities(user);
  const [stale, unread, tasks, cfg] = await Promise.all([a.can("inbox") && !user.companyIsDemo ? numbersInTrouble(actorOf(user), a.can("numbers")) : [], unreadCount(actorOf(user)), a.can("tasks") ? myOpenCounts(actorOf(user)) : null, getPlatformConfig()]);
  const news = activeAnnouncement(cfg.announcement, user.role);
  const all: (RailItem & { show: boolean })[] = [
    { href: "/", label: t("home"), icon: "home", show: true },
    { href: "/inbox", label: t("inbox"), icon: "inbox", show: a.can("inbox") },
    { href: "/work", label: t("work"), icon: "work", show: a.can("work") },
    { href: "/contacts", label: t("contacts"), icon: "contacts", show: a.can("contacts") },
    { href: "/tasks", label: t("tasks"), icon: "tasks", badge: tasks?.late || undefined, show: a.can("tasks") },
    { href: "/forms", label: t("forms"), icon: "forms", show: a.can("forms") },
    { href: "/campaigns", label: t("campaigns"), icon: "campaigns", show: a.can("campaigns") && user.role !== "agent" },
    { href: "/finance", label: t("finance"), icon: "finance", show: a.can("finance") },
    { href: "/reports", label: t("reports"), icon: "reports", show: a.can("reports") && user.role !== "agent" },
    { href: "/notifications", label: t("notifications"), icon: "bell", badge: unread, show: true },
  ];
  const items: RailItem[] = all.filter((i) => i.show).map((i) => ({ href: i.href, label: i.label, icon: i.icon, badge: i.badge }));
  const settings: RailItem | undefined = user.role === "admin" ? { href: "/settings", label: t("settings"), icon: "settings" } : undefined;
  // Company admins see when the trial ends, renewal is due, or the grace period runs.
  const ts = await getTranslations("service");
  const notice =
    user.role === "admin" && user.companyId && !user.actingAsPlatform
      ? await (async () => {
          const { getDb } = await import("@/db/client");
          const s = await import("@/db/schema");
          const { eq } = await import("drizzle-orm");
          const { serviceNotice } = await import("@/lib/platform/plans");
          const [c] = await getDb().select({ status: s.company.status, trialEndsAt: s.company.trialEndsAt, subscriptionEndsAt: s.company.subscriptionEndsAt, plan: s.company.plan }).from(s.company).where(eq(s.company.id, user.companyId!));
          const { getPlans, PLAN_KEYS } = await import("@/lib/platform/plans");
          const plans = await getPlans();
          return c ? serviceNotice(c, new Date(), { ...cfg.billing, freePlans: PLAN_KEYS.filter((k) => plans[k].billing === "free") }) : null;
        })()
      : null;
  return (
    <>
      {user.actingAsPlatform && (
        <div role="status" className={`flex items-center gap-3 px-5 py-2 text-sm text-white ${user.companyIsOperator ? "bg-gray-900" : "bg-orange-900"}`}>
          <Icon name="shield" size={18} />
          <span className="flex-1">{user.companyIsOperator ? tp("houseBanner") : tp("banner", { company: user.companyName ?? "" })}</span>
          <form action={exitCompanyAction}>
            <button className={`rounded-md bg-white px-3 py-1 font-semibold ${user.companyIsOperator ? "text-gray-900" : "text-orange-900"}`}>{user.companyIsOperator ? tp("houseExit") : tp("exit")}</button>
          </form>
        </div>
      )}
      <div className="flex min-h-screen">
        <Rail
          items={items}
          settings={settings}
          user={{ name: user.name, company: user.companyName, platform: !!user.platformRole }}
          labels={{ signOut: t("signOut"), language: t("language"), platform: tp("title"), account: t("account"), more: t("more"), help: t("help"), search: t("search") }}
          localeToggle={
            <form action={setLocale}>
              <input type="hidden" name="locale" value={locale === "en" ? "ar" : "en"} />
              <button className="w-full rounded-md px-3 py-1.5 text-start hover:bg-background">{t("language")}</button>
            </form>
          }
        />
        <main className={`min-w-0 flex-1 pb-16 md:pb-0 ${companies.list.length ? "max-md:[--strip:3rem]" : ""}`}>
          <VisibleHeight />
          <OutboxHost />
          <SearchDialog />
          <CompanyWatch companyId={user.companyId} loginId={user.loginId} />
          {companies.list.length > 0 && (
            <div className="flex h-12 items-center border-b border-line bg-surface px-3 md:hidden">
              <CompanySwitcher {...companies} name={user.companyName} />
            </div>
          )}
          <TopBar
            companies={companies}
            user={{ name: user.name, company: user.companyName, platform: !!user.platformRole }}
            unread={unread}
            labels={{ search: t("search"), notifications: t("notifications"), help: t("help"), signOut: t("signOut"), platform: tp("title"), account: t("account") }}
            localeToggle={
              <form action={setLocale}>
                <input type="hidden" name="locale" value={locale === "en" ? "ar" : "en"} />
                <button className="w-full rounded-md px-3 py-1.5 text-start hover:bg-background">{t("language")}</button>
              </form>
            }
          />
          <DeniedNotice />
          {stale.length > 0 && (
            <SyncBanner
              text={stale.length > 1 ? t("staleMany", { n: stale.length }) : stale[0].lastSyncAt ? t("stale", { label: stale[0].label, at: (await getDates()).at(stale[0].lastSyncAt) }) : t("staleNever", { label: stale[0].label })}
              action={user.role === "admin" && a.can("numbers") ? { href: "/settings/numbers", label: t("staleOpen") } : null}
            />
          )}
          {notice && (
            <p role="status" className={`px-4 py-2 text-center text-sm ${notice.kind === "grace" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>
              {ts(`notice_${notice.kind}`, { n: notice.days, date: (await getDates()).day(notice.date) })}
            </p>
          )}
          {user.companyIsDemo && (
            <p role="status" className="flex items-center justify-center gap-2 bg-violet-50 px-4 py-2 text-center text-sm text-violet-950">
              <Icon name="shield" size={16} />
              <span>{tp("demoBanner")}</span>
            </p>
          )}
          {news && (
            <p role="status" className={`flex items-center justify-center gap-2 px-4 py-2 text-center text-sm ${news.tone === "critical" ? "bg-red-600 text-white" : news.tone === "warning" ? "bg-amber-100 text-amber-950" : "bg-sky-50 text-sky-900"}`}>
              <Icon name={news.tone === "info" ? "bell" : "shield"} size={16} />
              <span className="whitespace-pre-line">{news.text}</span>
            </p>
          )}
          {children}
        </main>
      </div>
    </>
  );
}
