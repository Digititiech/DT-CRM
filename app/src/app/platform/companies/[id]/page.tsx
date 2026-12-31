import { DateInput } from "@/components/date-input";
import { getDates } from "@/lib/dates-server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { requirePlatform } from "@/lib/guard";
import { companiesWithStats } from "@/lib/platform/stats";
import { extrasOf, getPlans, serviceNotice, subscriptionPrice, totalLimit, PLAN_KEYS } from "@/lib/platform/plans";
import { getPlatformConfig } from "@/lib/platform/config";
import { LifecyclePanel } from "./lifecycle-panel";
import { canPlatform } from "@/lib/platform/staff";
import { FEATURES, companyHas, type CompanyFeatures } from "@/lib/permissions/features";
import { ActionForm } from "@/components/action-form";
import { ConfirmDelete } from "@/components/confirm-delete";
import { btnCls, inputCls } from "@/components/ui-classes";
import { archiveCompanyAction, enterCompanyAction, saveExtrasAction, saveFeaturesAction, saveServiceAction, setPlanAction } from "../../actions";

const dateInput = (d: Date | null) => (d ? new Date(d.getTime() + 4 * 3_600_000).toISOString().slice(0, 10) : "");

/** One company: service state and dates, package, usage against limits, feature overrides, notes. */
export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requirePlatform("companies.view");
  const t = await getTranslations("platform.company");
  const tc = await getTranslations("platform.companiesPage");
  const locale = await getLocale();
  const fmt = await getFormatter();
  const dt = await getDates();
  const me = { id: u.loginId, platformRole: u.platformRole, platformPermissions: u.platformPermissions };
  const [all, plans, cfg] = await Promise.all([companiesWithStats(me), getPlans(), getPlatformConfig()]);
  const c = all.find((x) => x.id === id);
  if (!c) notFound();
  const canEdit = canPlatform(me, "companies.edit");
  const lim = { users: totalLimit(c.limits, "users"), numbers: totalLimit(c.limits, "numbers") };
  const extras = extrasOf(c.limits);
  const due = plans[c.plan as "full"] ? (["monthly", "yearly"] as const).map((x) => [x, subscriptionPrice(plans[c.plan as "full"], extras, x)] as const) : [];
  const free = PLAN_KEYS.filter((k) => plans[k].billing === "free");
  const isFree = free.includes(c.plan as "partner");
  const notice = serviceNotice(c, new Date(), { ...cfg.billing, freePlans: free });
  const st = c.stats;
  const card = "rounded-[14px] border border-line bg-surface p-5";
  const meter = (n: number, max: number | null | undefined) => (
    <span className="h-1.5 w-full overflow-hidden rounded-full bg-line-soft">
      <span className={`block h-full rounded-full ${max && n >= max ? "bg-danger" : "bg-brand"}`} style={{ width: `${max ? Math.min(100, (n * 100) / max) : 0}%` }} />
    </span>
  );

  return (
    <div className="flex max-w-5xl flex-col gap-4 px-4 py-6 md:px-8">
      <nav className="text-[13px] text-gray-600"><Link href="/platform/companies">{tc("title")}</Link> › {c.name}</nav>
      <header className="flex flex-wrap items-center gap-3">
        <div className="flex-1">
          <h1 className="text-[22px] font-bold">{c.name}</h1>
          <div className="text-sm text-muted">
            <span dir="ltr">{c.slug}</span> · {tc(`statuses.${c.status}`)} · {plans[c.plan as "full"]?.nameAr ?? c.plan} · {t("since", { date: dt.day(c.createdAt) })}
          </div>
        </div>
        {canPlatform(me, "companies.enter") && c.status !== "archived" && (
          <form action={enterCompanyAction.bind(null, c.id)}><button className={btnCls}>{tc("enter")}</button></form>
        )}
        {canPlatform(me, "import") && <Link href={`/platform/import/${c.id}`} className="flex h-10 items-center rounded-[10px] border border-line px-4 text-sm font-semibold">{t("import")}</Link>}
      </header>
      {notice && <p className={`rounded-[10px] px-4 py-2.5 text-sm ${notice.kind === "grace" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>{t(`notice_${notice.kind}`, { n: notice.days, date: dt.day(notice.date) })}</p>}

      <section className={card}>
        <h2 className="mb-3 font-bold">{t("usage")}</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {([["users", st?.active_users ?? 0, lim.users], ["numbers", st?.numbers ?? 0, lim.numbers]] as const).map(([k, n, max]) => (
            <div key={k} className="flex flex-col gap-1.5">
              <div className="flex justify-between text-sm"><span>{t(k)}</span><span className="tabular-nums">{max ? `${n} / ${max}` : `${n} · ${t("noLimit")}`}</span></div>
              {meter(n, max)}
            </div>
          ))}
          <div className="flex flex-col gap-1 text-sm">
            <div>{t("contacts")}: <b className="tabular-nums">{fmt.number(st?.contacts ?? 0)}</b></div>
            <div>{t("openCards")}: <b className="tabular-nums">{fmt.number(st?.open_cards ?? 0)}</b></div>
            <div>{t("messages30")}: <b className="tabular-nums">{fmt.number(st?.messages_30d ?? 0)}</b></div>
            <div className={st?.numbers_down ? "text-danger" : ""}>{t("connected", { ok: st?.numbers_connected ?? 0, all: st?.numbers ?? 0 })}</div>
            <div className="text-gray-600">{t("lastLogin")}: {st?.last_login ? dt.at(st.last_login) : "—"}</div>
          </div>
        </div>
      </section>

      {canEdit && c.status !== "archived" && (
        <LifecyclePanel
          id={c.id}
          name={c.name}
          status={c.status}
          pausedAt={c.pausedAt?.toISOString() ?? null}
          resumeAt={c.resumeAt?.toISOString() ?? null}
          pauseExtends={c.pauseExtends}
          stoppedAt={c.stoppedAt?.toISOString() ?? null}
        />
      )}

      {canEdit && c.status !== "archived" && (
        <div className="grid gap-4 md:grid-cols-2">
          <section className={card}>
            <h2 className="mb-1 font-bold">{t("service")}</h2>
            <p className="mb-3 text-sm text-muted">{t("serviceHelp")}</p>
            <ActionForm action={saveServiceAction.bind(null, c.id)} className="grid gap-3">
              {["active", "trial", "suspended"].includes(c.status) && !isFree ? (
                <fieldset className="flex flex-wrap gap-4 text-sm">
                  <legend className="sr-only">{tc("status")}</legend>
                  {(["active", "trial", "suspended"] as const).map((x) => (
                    <label key={x} className="flex items-center gap-1.5">
                      <input type="radio" name="status" value={x} defaultChecked={c.status === x} />
                      {tc(`statuses.${x}`)}
                    </label>
                  ))}
                </fieldset>
              ) : (
                <p className="rounded-[10px] bg-background px-3 py-2 text-sm">{isFree ? t("freePlan") : t("statusByPanel", { status: tc(`statuses.${c.status}`) })}</p>
              )}
              {!isFree && (
                <div className="grid grid-cols-2 gap-3">
                  <label className="grid gap-1 text-sm">{t("trialEnds")}<DateInput name="trialEndsAt" defaultValue={dateInput(c.trialEndsAt)} className={inputCls} /></label>
                  <label className="grid gap-1 text-sm">{t("paidUntil")}<DateInput name="subscriptionEndsAt" defaultValue={dateInput(c.subscriptionEndsAt)} className={inputCls} /></label>
                </div>
              )}
              <label className="grid gap-1 text-sm">{t("notes")}<textarea name="notes" rows={3} defaultValue={c.notes ?? ""} className="rounded-[10px] border border-line px-3 py-2 outline-none focus:border-brand" /></label>
              <button className={`${btnCls} justify-self-start`}>{t("save")}</button>
            </ActionForm>
          </section>
          <section className={card}>
            <h2 className="mb-1 font-bold">{t("plan")}</h2>
            <p className="mb-3 text-sm text-muted">{t("planHelp")}</p>
            <ActionForm action={setPlanAction.bind(null, c.id)} className="grid gap-2">
              {PLAN_KEYS.map((k) => (
                <label key={k} className={`flex items-center gap-3 rounded-[12px] border px-3 py-2.5 text-sm ${c.plan === k ? "border-brand bg-brand-soft" : "border-line"}`}>
                  <input type="radio" name="plan" value={k} defaultChecked={c.plan === k} />
                  <span className="flex-1 font-semibold">{locale === "en" ? plans[k].nameEn : plans[k].nameAr}</span>
                  <span className="text-xs text-gray-600">
                    {t("planLimits", { users: plans[k].limits.users ?? "∞", numbers: plans[k].limits.numbers ?? "∞" })}
                  </span>
                </label>
              ))}
              <button className={`${btnCls} justify-self-start`}>{t("changePlan")}</button>
            </ActionForm>
            <h3 className="mb-1 mt-5 font-bold">{t("extras")}</h3>
            <p className="mb-3 text-sm text-muted">{t("extrasHelp")}</p>
            <ActionForm action={saveExtrasAction.bind(null, c.id)} className="grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1 text-sm">{t("extraNumbers")}<input type="number" name="extraNumbers" min={0} defaultValue={extras.extraNumbers} className={inputCls} /></label>
                <label className="grid gap-1 text-sm">{t("extraUsers")}<input type="number" name="extraUsers" min={0} defaultValue={extras.extraUsers} className={inputCls} /></label>
              </div>
              <button className={`${btnCls} justify-self-start`}>{t("save")}</button>
            </ActionForm>
            {due.some(([, d]) => d) && (
              <dl className="mt-4 grid gap-1 rounded-[10px] bg-background px-3 py-2 text-sm">
                {due.map(([x, d]) => d && (
                  <div key={x} className="flex justify-between gap-2">
                    <dt>{t(`due_${x}`)}{d.offer && <span className="ms-1.5 rounded bg-amber-100 px-1.5 text-xs text-amber-900">{t("onOffer")}</span>}</dt>
                    <dd className="font-bold tabular-nums">{fmt.number(d.total)} {d.currency}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
        </div>
      )}

      {canEdit && c.status !== "archived" && (
        <section className={card}>
          <h2 className="mb-1 font-bold">{t("features")}</h2>
          <p className="mb-3 text-sm text-muted">{t("featuresHelp")}</p>
          <ActionForm action={saveFeaturesAction.bind(null, c.id)} className="grid gap-3">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f) => (
                <label key={f.key} className={`flex items-center gap-2 text-sm ${f.partOf ? "ps-5 text-muted" : ""}`}>
                  <input type="checkbox" name={`f_${f.key}`} defaultChecked={companyHas(c.features as CompanyFeatures, f.key)} />
                  {locale === "en" ? f.labelEn : f.labelAr}
                  {!plans[c.plan as "full"]?.features.includes(f.key) && <span className="text-[11px] text-amber-700">({t("outsidePlan")})</span>}
                </label>
              ))}
            </div>
            <button className={`${btnCls} justify-self-start`}>{t("save")}</button>
          </ActionForm>
        </section>
      )}

      {u.platformRole === "admin" && c.status !== "archived" && (
        <section className={`${card} flex flex-wrap items-center gap-3 border-red-200`}>
          <div className="flex-1">
            <h2 className="font-bold text-danger">{t("archiveTitle")}</h2>
            <p className="text-sm text-muted">{t("archiveHelp", { h: cfg.retention.companyPurgeHours })}</p>
          </div>
          <ConfirmDelete label={t("archive")} action={archiveCompanyAction.bind(null, c.id)} title={t("archiveConfirm", { name: c.name })} body={t("archiveHelp", { h: cfg.retention.companyPurgeHours })} redirectTo="/platform/bin" />
        </section>
      )}
    </div>
  );
}
