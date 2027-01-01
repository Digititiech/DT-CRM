import { getDates } from "@/lib/dates-server";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { requirePlatform } from "@/lib/guard";
import { companiesWithStats } from "@/lib/platform/stats";
import { getPlans, PLAN_KEYS, totalLimit } from "@/lib/platform/plans";
import { getPlatformConfig } from "@/lib/platform/config";
import { canPlatform } from "@/lib/platform/staff";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { createCompanyAction, enterCompanyAction } from "../actions";
import { CountrySelect } from "@/components/country-select";
import { countryOfCurrency } from "@/lib/settings/country";
import { DemoCard } from "./demo-card";

const STATUS: Record<string, string> = { active: "bg-green-100 text-green-800", trial: "bg-blue-100 text-blue-800", paused: "bg-amber-100 text-amber-900", suspended: "bg-orange-100 text-orange-900", cancelled: "bg-red-100 text-red-800", archived: "bg-gray-200 text-gray-700" };

/** All companies with their package, state and usage against limits. */
export default async function Companies({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; plan?: string; new?: string }> }) {
  const u = await requirePlatform("companies.view");
  const sp = await searchParams;
  const t = await getTranslations("platform.companiesPage");
  const fmt = await getFormatter();
  const dt = await getDates();
  const me = { id: u.loginId, platformRole: u.platformRole, platformPermissions: u.platformPermissions };
  const [all, plans, cfg] = await Promise.all([companiesWithStats(me), getPlans(), getPlatformConfig()]);
  const q = (sp.q ?? "").trim().toLowerCase();
  const list = all.filter(
    (c) => c.status !== "archived" && (!sp.status || c.status === sp.status) && (!sp.plan || c.plan === sp.plan) && (!q || c.name.toLowerCase().includes(q) || c.slug.includes(q)),
  );
  const canEdit = canPlatform(me, "companies.edit");
  const canEnter = canPlatform(me, "companies.enter");
  const of = (n: number | undefined, max: number | null | undefined) => (max ? `${n ?? 0} / ${max}` : `${n ?? 0}`);
  const sel = "h-9 rounded-[10px] border border-line bg-surface px-2 text-sm";
  return (
    <div className="flex flex-col gap-4 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-[22px] font-bold">{t("title")}</h1>
        {canEdit && <Link href="/platform/companies?new=1" className="flex h-10 items-center rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink">+ {t("new")}</Link>}
      </div>
      <form className="flex flex-wrap items-center gap-2">
        <input name="q" defaultValue={sp.q} placeholder={t("search")} aria-label={t("search")} className={`${inputCls} !h-9 !w-64`} />
        <select name="status" defaultValue={sp.status ?? ""} aria-label={t("status")} className={sel}>
          <option value="">{t("allStatuses")}</option>
          {["active", "trial", "paused", "suspended", "cancelled"].map((x) => <option key={x} value={x}>{t(`statuses.${x}`)}</option>)}
        </select>
        <select name="plan" defaultValue={sp.plan ?? ""} aria-label={t("plan")} className={sel}>
          <option value="">{t("allPlans")}</option>
          {PLAN_KEYS.map((k) => <option key={k} value={k}>{plans[k].nameAr}</option>)}
        </select>
        <button className="h-9 rounded-[10px] border border-line px-3 text-sm font-semibold">{t("apply")}</button>
      </form>

      {canEdit && (await (async () => {
        const { demoCompanyId, demoSettings } = await import("@/lib/platform/demo");
        const { headers } = await import("next/headers");
        const [id, st] = await Promise.all([demoCompanyId(), demoSettings()]);
        let counts: { contacts: number; chats: number; cards: number } | null = null;
        if (id) {
          const { withSystem } = await import("@/db/client");
          const { sql } = await import("drizzle-orm");
          counts = await withSystem(id, async (tx) => (await tx.execute<{ contacts: number; chats: number; cards: number }>(sql`SELECT (SELECT count(*)::int FROM contact) contacts, (SELECT count(*)::int FROM conversation) chats, (SELECT count(*)::int FROM work_item) cards`)).rows[0]);
        }
        const h = await headers();
        const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
        return <DemoCard id={id} isAdmin={me.platformRole === "admin"} canEnter={canEnter} linkOn={st.linkOn} link={st.linkToken ? `${origin}/demo/${st.linkToken}` : null} resetAt={st.resetAt} counts={counts} names={st.names} daily={st.daily} />;
      })())}

      {sp.new && canEdit && (
        <section className="rounded-[14px] border border-brand bg-surface p-5">
          <h2 className="mb-1 font-bold">{t("new")}</h2>
          <p className="mb-3 text-sm text-muted">{t("newHelp")}</p>
          <ActionForm action={createCompanyAction} resetOnSuccess className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">{t("companyName")}<input name="name" required className={inputCls} /></label>
            <label className="grid gap-1 text-sm">{t("slug")}<input name="slug" dir="ltr" placeholder="eitmam" className={inputCls} /></label>
            <label className="grid gap-1 text-sm">{t("country")}<CountrySelect locale={await getLocale()} defaultValue={countryOfCurrency(cfg.newCompany.currency)} className={inputCls} /><span className="text-xs text-muted">{t("countryHelp")}</span></label>
            <label className="grid gap-1 text-sm">{t("ownerName")}<input name="ownerName" required className={inputCls} /></label>
            <label className="grid gap-1 text-sm">{t("ownerEmail")}<input name="ownerEmail" type="email" required dir="ltr" className={inputCls} /></label>
            <label className="grid gap-1 text-sm">{t("plan")}
              <select name="plan" defaultValue={cfg.newCompany.plan} className={inputCls}>
                {PLAN_KEYS.map((k) => <option key={k} value={k}>{plans[k].nameAr}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm">{t("trialDays")}<input name="trialDays" type="number" min={0} max={90} defaultValue={cfg.newCompany.trialDays || ""} placeholder="0" className={inputCls} /></label>
            <p className="text-xs text-muted sm:col-span-2">{t("inviteNote")}</p>
            <div className="flex gap-2 sm:col-span-2">
              <button className={btnCls}>{t("create")}</button>
              <Link href="/platform/companies" className="flex h-10 items-center rounded-[10px] border border-line px-4 text-sm">{t("cancel")}</Link>
            </div>
          </ActionForm>
        </section>
      )}

      <div className="overflow-x-auto rounded-[14px] border border-line bg-surface">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-line-soft text-xs text-gray-600">
            <tr>
              {["name", "plan", "status", "users", "numbers", "contacts", "lastLogin", "renewal", ""].map((h) => (
                <th key={h} className="px-3 py-2.5 text-start font-semibold">{h && t(`cols.${h}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={9} className="p-8 text-center text-muted">{t("none")}</td></tr>}
            {list.map((c) => {
              const lim = { users: totalLimit(c.limits, "users"), numbers: totalLimit(c.limits, "numbers") };
              return (
                <tr key={c.id} className="border-t border-line-soft hover:bg-background">
                  <td className="px-3 py-2.5">
                    <Link href={`/platform/companies/${c.id}`} className="font-semibold text-foreground hover:text-brand">{c.name}</Link>
                    <div className="text-xs text-subtle" dir="ltr">{c.slug}</div>
                  </td>
                  <td className="px-3 py-2.5">{plans[c.plan as "full"]?.nameAr ?? c.plan}</td>
                  <td className="px-3 py-2.5"><span className={`rounded-md px-2 py-0.5 text-xs ${STATUS[c.status] ?? ""}`}>{t(`statuses.${c.status}`)}</span></td>
                  <td className="px-3 py-2.5 tabular-nums">{of(c.stats?.active_users, lim.users)}</td>
                  <td className={`px-3 py-2.5 tabular-nums ${c.stats?.numbers_down ? "text-danger" : ""}`}>{of(c.stats?.numbers, lim.numbers)}{c.stats?.numbers_down ? ` · ${t("down", { n: c.stats.numbers_down })}` : ""}</td>
                  <td className="px-3 py-2.5 tabular-nums">{fmt.number(c.stats?.contacts ?? 0)}</td>
                  <td className="px-3 py-2.5 text-gray-600">{c.stats?.last_login ? fmt.relativeTime(new Date(c.stats.last_login)) : "—"}</td>
                  <td className="px-3 py-2.5 text-gray-600">{c.status === "trial" && c.trialEndsAt ? t("trialUntil", { date: dt.day(c.trialEndsAt) }) : c.subscriptionEndsAt ? dt.day(c.subscriptionEndsAt) : "—"}</td>
                  <td className="px-3 py-2.5">
                    {canEnter && (
                      <form action={enterCompanyAction.bind(null, c.id)}>
                        <button className="h-8 rounded-lg border border-line px-3 text-xs font-semibold hover:bg-background">{t("enter")}</button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
