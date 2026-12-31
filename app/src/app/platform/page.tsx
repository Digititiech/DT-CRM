import { getDates } from "@/lib/dates-server";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { requirePlatform } from "@/lib/guard";
import { companiesWithStats } from "@/lib/platform/stats";
import { getPlans, serviceNotice, PLAN_KEYS } from "@/lib/platform/plans";
import { getPlatformConfig } from "@/lib/platform/config";

/** What needs the platform team today: companies by state, numbers down, renewals due. */
export default async function PlatformHome() {
  const u = await requirePlatform("companies.view");
  const t = await getTranslations("platform.home");
  const tc = await getTranslations("platform.companiesPage");
  const fmt = await getFormatter();
  const dt = await getDates();
  const me = { id: u.loginId, platformRole: u.platformRole, platformPermissions: u.platformPermissions };
  const [list, plans, cfg] = await Promise.all([companiesWithStats(me), getPlans(), getPlatformConfig()]);
  const live = list.filter((c) => c.status !== "archived");
  const by = (st: string) => live.filter((c) => c.status === st).length;
  const due = live
    .map((c) => ({ c, n: serviceNotice(c, new Date(), { ...cfg.billing, freePlans: PLAN_KEYS.filter((k) => plans[k].billing === "free") }) }))
    .filter((x) => x.n)
    .sort((a, b) => a.n!.days - b.n!.days);
  const down = live.filter((c) => (c.stats?.numbers_down ?? 0) > 0);
  const quietBefore = new Date(new Date().setDate(new Date().getDate() - 14));
  const quiet = live.filter((c) => c.status === "active" && (!c.stats?.last_login || new Date(c.stats.last_login) < quietBefore));
  const sum = (k: "users" | "contacts" | "messages_30d" | "numbers_connected" | "numbers") => live.reduce((a, c) => a + (c.stats?.[k] ?? 0), 0);
  const tile = "rounded-[14px] border border-line bg-surface p-4";

  return (
    <div className="flex max-w-6xl flex-col gap-5 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <h1 className="text-[22px] font-bold">{t("title")}</h1>
          <p className="text-sm text-muted">{t("help")}</p>
        </div>
        <Link href="/platform/companies?new=1" className="flex h-10 items-center rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink">+ {tc("new")}</Link>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className={tile}>
          <div className="text-sm text-muted">{t("companies")}</div>
          <div className="mt-1 text-[26px] font-bold tabular-nums">{fmt.number(live.length)}</div>
          <div className="text-xs text-muted">{t("byStatus", { active: by("active"), trial: by("trial"), suspended: by("suspended") + by("paused") + by("cancelled") })}</div>
        </div>
        <div className={tile}>
          <div className="text-sm text-muted">{t("numbers")}</div>
          <div className="mt-1 text-[26px] font-bold tabular-nums">{fmt.number(sum("numbers_connected"))} / {fmt.number(sum("numbers"))}</div>
          <div className={`text-xs ${down.length ? "font-semibold text-danger" : "text-muted"}`}>{down.length ? t("numbersDown", { n: down.length }) : t("allConnected")}</div>
        </div>
        <div className={tile}>
          <div className="text-sm text-muted">{t("users")}</div>
          <div className="mt-1 text-[26px] font-bold tabular-nums">{fmt.number(sum("users"))}</div>
          <div className="text-xs text-muted">{t("contacts", { n: fmt.number(sum("contacts")) })}</div>
        </div>
        <div className={tile}>
          <div className="text-sm text-muted">{t("messages")}</div>
          <div className="mt-1 text-[26px] font-bold tabular-nums">{fmt.number(sum("messages_30d"))}</div>
          <div className="text-xs text-muted">{t("last30")}</div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className={tile}>
          <h2 className="mb-2 font-bold">{t("needsYou")}</h2>
          {due.length === 0 && down.length === 0 && quiet.length === 0 && <p className="text-sm text-muted">{t("allGood")}</p>}
          <ul className="flex flex-col divide-y divide-line-soft">
            {down.map((c) => (
              <li key={`d${c.id}`} className="flex items-center gap-2 py-2 text-sm">
                <span className="h-2 w-2 rounded-full bg-danger" />
                <Link href={`/platform/companies/${c.id}`} className="flex-1 font-semibold text-foreground">{c.name}</Link>
                <span className="text-danger">{t("downShort", { n: c.stats!.numbers_down })}</span>
              </li>
            ))}
            {due.map(({ c, n }) => (
              <li key={`r${c.id}`} className="flex items-center gap-2 py-2 text-sm">
                <span className={`h-2 w-2 rounded-full ${n!.kind === "grace" ? "bg-danger" : "bg-amber-500"}`} />
                <Link href={`/platform/companies/${c.id}`} className="flex-1 font-semibold text-foreground">{c.name}</Link>
                <span className="text-gray-600">{t(`notice_${n!.kind}`, { n: n!.days, date: dt.day(n!.date) })}</span>
              </li>
            ))}
            {quiet.map((c) => (
              <li key={`q${c.id}`} className="flex items-center gap-2 py-2 text-sm">
                <span className="h-2 w-2 rounded-full bg-gray-400" />
                <Link href={`/platform/companies/${c.id}`} className="flex-1 font-semibold text-foreground">{c.name}</Link>
                <span className="text-gray-600">{c.stats?.last_login ? t("quiet", { date: dt.day(c.stats.last_login) }) : t("neverSignedIn")}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className={tile}>
          <h2 className="mb-2 font-bold">{t("byPlan")}</h2>
          <ul className="flex flex-col gap-2">
            {PLAN_KEYS.map((k) => {
              const n = live.filter((c) => c.plan === k).length;
              return (
                <li key={k} className="flex items-center gap-3 text-sm">
                  <span className="w-24 font-semibold">{plans[k].nameAr}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-line-soft">
                    <span className="block h-full rounded-full bg-brand" style={{ width: `${live.length ? (n * 100) / live.length : 0}%` }} />
                  </span>
                  <span className="w-8 text-end tabular-nums">{n}</span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
