import { getDates } from "@/lib/dates-server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, sql } from "drizzle-orm";
import { getFormatter, getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { getSmtpPublic } from "@/lib/mail/settings";
import { getPlatformConfig } from "@/lib/platform/config";
import { getPlans, PLAN_KEYS } from "@/lib/platform/plans";
import { ActionForm } from "@/components/action-form";
import { Icon } from "@/components/icons";
import { btnCls, inputCls } from "@/components/ui-classes";
import { testSmtpAction } from "../actions";
import { PlatformMailForm } from "./mail-form";
import { DrivePanel } from "./drive-panel";
import { MetaPanel } from "./meta-panel";
import { AnnouncementForm, BillingForm, GeneralForm, LegalForm, LogoForm, NewCompanyForm, OperatorForm, SeoForm } from "./config-forms";
import { siteUrl, siteWords } from "@/lib/seo";

export const dynamic = "force-dynamic";

const TABS = ["general", "seo", "operator", "legal", "companies", "billing", "announcement", "integrations", "meta", "mail", "system"] as const;
type Tab = (typeof TABS)[number];
const ICONS: Record<Tab, string> = { general: "settings", seo: "search", operator: "work", legal: "forms", integrations: "settings", meta: "inbox", companies: "contacts", billing: "reports", announcement: "campaigns", mail: "inbox", system: "shield" };

/** Platform → Settings: everything the platform admin sets once for all companies. Platform admin only. */
export default async function PlatformSettings({ searchParams }: { searchParams: Promise<{ tab?: string; drive?: string }> }) {
  const u = await getSessionUser();
  if (!u) redirect("/login");
  if (u.platformRole !== "admin") redirect("/platform");
  const sp = await searchParams;
  const tab: Tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? (sp.tab as Tab) : "general";
  const t = await getTranslations("platform.config");
  const fmt = await getFormatter();
  const [cfg, plans, smtp] = await Promise.all([getPlatformConfig(), getPlans(), getSmtpPublic()]);

  return (
    <div className="flex max-w-6xl flex-col gap-5 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <h1 className="text-[22px] font-bold">{t("title")}</h1>
          <p className="text-sm text-muted">{t("help")}</p>
        </div>
        {cfg.updatedAt && <span className="text-xs text-subtle">{t("lastSaved", { when: fmt.relativeTime(cfg.updatedAt) })}</span>}
      </div>

      <div className="grid gap-5 md:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label={t("title")} className="flex gap-1 overflow-x-auto md:flex-col">
          {TABS.map((k) => (
            <Link
              key={k}
              href={`/platform/settings?tab=${k}`}
              aria-current={tab === k ? "page" : undefined}
              className={`flex shrink-0 items-start gap-3 rounded-[12px] px-3 py-2.5 text-sm ${tab === k ? "bg-surface font-semibold shadow-[0_0_0_1px_var(--line)]" : "text-muted hover:bg-surface/60 hover:text-foreground"}`}
            >
              <Icon name={ICONS[k] as "settings"} size={18} />
              <span className="flex flex-col">
                <span>{t(`tab_${k}`)}</span>
                <span className="hidden text-xs font-normal text-subtle md:block">{t(`tab_${k}_sub`)}</span>
              </span>
              {k === "announcement" && cfg.announcement.active && <span className="ms-auto mt-1 h-2 w-2 rounded-full bg-ok" aria-label={t("a_on")} />}
              {k === "legal" && !cfg.legal.privacyAr && !cfg.legal.termsAr && <span className="ms-auto mt-1 h-2 w-2 rounded-full bg-warn" aria-label={t("lg_empty")} />}
              {k === "mail" && !smtp && <span className="ms-auto mt-1 h-2 w-2 rounded-full bg-danger" aria-label={t("m_missing")} />}
            </Link>
          ))}
        </nav>

        <section className="min-w-0 rounded-[14px] border border-line bg-surface p-5">
          <header className="mb-1">
            <h2 className="text-lg font-bold">{t(`tab_${tab}`)}</h2>
            <p className="text-sm text-muted">{t(`tab_${tab}_desc`)}</p>
          </header>
          {tab === "general" && (
            <>
              <LogoForm logo={cfg.brand.logo} name={cfg.general.name} />
              <GeneralForm initial={cfg.general} />
            </>
          )}
          {tab === "seo" && <SeoForm initial={cfg.seo} ready={{ ar: await siteWords("ar", { ...cfg, seo: { ...cfg.seo, titleAr: "", descAr: "" } }), en: await siteWords("en", { ...cfg, seo: { ...cfg.seo, titleEn: "", descEn: "" } }) }} site={siteUrl()} logo={cfg.brand.logo} />}
          {tab === "operator" && <OperatorForm initial={cfg.operator} />}
          {tab === "legal" && (
            <LegalForm
              initial={cfg.legal}
              vars={{ name: cfg.general.name, owner: cfg.operator.legalNameAr || cfg.operator.legalNameEn, email: cfg.operator.email || cfg.general.supportEmail, country: cfg.operator.country }}
            />
          )}
          {tab === "companies" && <NewCompanyForm initial={cfg.newCompany} plans={PLAN_KEYS.map((k) => ({ key: k, name: plans[k].nameAr }))} />}
          {tab === "billing" && <BillingForm initial={cfg.billing} retention={cfg.retention} />}
          {tab === "announcement" && <AnnouncementForm initial={cfg.announcement} />}
          {tab === "integrations" && (
            <>
              <DriveSection result={sp.drive} />
              <DemandTab />
            </>
          )}
          {tab === "meta" && <MetaTab legal={!!(cfg.legal.privacyAr || cfg.legal.privacyEn) && !!(cfg.legal.termsAr || cfg.legal.termsEn)} />}
          {tab === "mail" && <MailTab email={u.email} smtp={smtp} />}
          {tab === "system" && <SystemTab />}
        </section>
      </div>
    </div>
  );
}

async function MailTab({ email, smtp }: { email: string; smtp: Awaited<ReturnType<typeof getSmtpPublic>> }) {
  const t = await getTranslations("mailSettings");
  const fmt = await getFormatter();
  const log = await getDb().select().from(s.mailLog).orderBy(desc(s.mailLog.createdAt)).limit(15);
  const v = smtp ?? { provider: "gmail" as const, host: "smtp.gmail.com", port: 465, secure: true, user: "", fromName: "DT-CRM", fromEmail: "", hasPassword: false };
  const color: Record<string, string> = { sent: "text-green-700", failed: "text-red-700", skipped: "text-gray-500" };
  return (
    <div className="mt-4 grid gap-6 lg:grid-cols-2">
      <div className="space-y-3">
        <h3 className="font-semibold">{t("server")}</h3>
        <p className="text-sm text-muted">{t("help")}</p>
        <PlatformMailForm initial={v} />
      </div>
      <div className="space-y-5">
        <div className="space-y-3 rounded-[12px] border border-line p-4">
          <h3 className="font-semibold">{t("test")}</h3>
          <ActionForm action={testSmtpAction} className="flex gap-2">
            <input name="to" type="email" required dir="ltr" defaultValue={email} className={`${inputCls} !w-auto flex-1`} />
            <button className={btnCls}>{t("send")}</button>
          </ActionForm>
        </div>
        <div className="space-y-2 rounded-[12px] border border-line p-4">
          <h3 className="font-semibold">{t("log")}</h3>
          {log.length === 0 && <p className="text-sm text-muted">{t("noLog")}</p>}
          <ul className="space-y-1 text-sm">
            {log.map((m) => (
              <li key={m.id} className="flex flex-wrap gap-x-2">
                <span className={`font-semibold ${color[m.status] ?? ""}`}>{t(`status.${m.status}` as "status.sent")}</span>
                <span dir="ltr">{m.to}</span>
                <span className="text-subtle">{t(`kind.${m.kind.replace(/\./g, "_")}` as "kind.test")}</span>
                <span className="ms-auto text-xs text-subtle">{fmt.relativeTime(m.createdAt)}</span>
                {m.error && <span className="w-full text-xs text-red-700" dir="ltr">{m.error}</span>}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** Read-only health of the installation: version, database, sizes, mail. */
async function SystemTab() {
  const t = await getTranslations("platform.config");
  const dt = await getDates();
  const fmt = await getFormatter();
  const db = getDb();
  const [info, rows, smtp] = await Promise.all([
    db.execute<{ size: string; version: string; started: Date; now: Date }>(sql`select pg_size_pretty(pg_database_size(current_database())) as size, current_setting('server_version') as version, pg_postmaster_start_time() as started, now() as now`),
    // Estimates from the planner's statistics: instant, and not limited by row security.
    db.execute<{ name: string; n: number }>(sql`select relname as name, greatest(reltuples, 0)::bigint::int as n from pg_class where relkind = 'r' and relname in ('company','user','contact','message','work_item','whatsapp_number','campaign','task')`),
    getSmtpPublic(),
  ]);
  const i = info.rows[0];
  const n = new Map(rows.rows.map((r) => [r.name, r.n]));
  const up = process.uptime();
  const items: [string, string][] = [
    [t("s_version"), process.env.APP_VERSION?.slice(0, 7) ?? "dev"],
    [t("s_uptime"), t("s_duration", { d: Math.floor(up / 86400), h: Math.floor((up % 86400) / 3600) })],
    [t("s_node"), process.version],
    [t("s_pg"), i?.version ?? "—"],
    [t("s_dbSize"), i?.size ?? "—"],
    [t("s_dbUp"), i ? fmt.relativeTime(new Date(i.started)) : "—"],
    [t("s_mail"), smtp ? `${t("s_mailOn")} · ${smtp.fromEmail || smtp.user}` : t("m_missing")],
    [t("s_clock"), i ? dt.at(i.now) + " (UAE)" : "—"],
  ];
  const counts: [string, string][] = [
    ["company", t("s_companies")], ["user", t("s_users")], ["contact", t("s_contacts")], ["message", t("s_messages")],
    ["work_item", t("s_cards")], ["whatsapp_number", t("s_numbers")], ["campaign", t("s_campaigns")], ["task", t("s_tasks")],
  ];
  return (
    <div className="mt-4 space-y-6">
      <dl className="grid gap-px overflow-hidden rounded-[12px] border border-line bg-line sm:grid-cols-2">
        {items.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3 bg-surface px-4 py-3">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="text-sm font-semibold tabular-nums" dir="auto">{v}</dd>
          </div>
        ))}
      </dl>
      <div>
        <h3 className="mb-2 text-sm font-semibold">{t("s_data")}</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {counts.map(([k, label]) => (
            <div key={k} className="rounded-[12px] border border-line p-3">
              <div className="text-xs text-muted">{label}</div>
              <div className="mt-1 text-xl font-bold tabular-nums"><span dir="ltr">≈ {fmt.number(n.get(k) ?? 0)}</span></div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-subtle">{t("s_estimate")}</p>
      </div>
      <p className="flex items-center gap-2 rounded-[10px] bg-background px-3 py-2 text-xs text-muted">
        <Icon name="shield" size={14} /> {t("s_backup")}
      </p>
    </div>
  );
}

/** The platform's own Google Drive: the connection, and what uses it. */
async function DriveSection({ result }: { result?: string }) {
  const { driveStatus } = await import("@/lib/google/drive");
  const { backupStatus } = await import("@/lib/backup/service");
  const [drive, backup] = await Promise.all([driveStatus(), backupStatus()]);
  const base = (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
  return <DrivePanel drive={drive} backup={backup} redirectUri={`${base}/api/platform/google/callback`} result={result} />;
}

/** The operator's Meta app: what to paste at Meta, what Meta approved, and the companies that may try the rest. */
async function MetaTab({ legal }: { legal: boolean }) {
  const { metaAppStatus } = await import("@/lib/meta/app");
  const { listCompanies } = await import("@/lib/platform/companies");
  const u = await getSessionUser();
  const [app, companies] = await Promise.all([metaAppStatus(), listCompanies({ id: u!.loginId, platformRole: u!.platformRole })]);
  const base = (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
  const addresses = [
    { key: "webhook", value: `${base}/api/meta/webhook` },
    ...(app ? [{ key: "verify", value: app.verifyToken }] : []),
    { key: "redirect", value: `${base}/api/meta/callback` },
    { key: "deauthorize", value: `${base}/api/meta/deauthorize` },
    { key: "deletion", value: `${base}/api/meta/deletion` },
    { key: "privacy", value: `${base}/legal/privacy` },
    { key: "terms", value: `${base}/legal/terms` },
  ];
  return <MetaPanel app={app} addresses={addresses} companies={companies.map((c) => ({ id: c.id, name: c.name }))} legal={legal} />;
}

/** What subscribers ask for among the integrations not built yet, most wanted first. */
async function DemandTab() {
  const t = await getTranslations("platform.config");
  const fmt = await getFormatter();
  const { integrationDemand } = await import("@/lib/integrations/service");
  const { INTEGRATIONS } = await import("@/lib/integrations/catalog");
  const rows = await integrationDemand();
  const live = INTEGRATIONS.filter((i) => i.status !== "soon");
  return (
    <div className="mt-8 space-y-3">
      <h3 className="font-bold">{t("i_wanted")}</h3>
      <p className="text-sm text-muted">{t("i_wantedHelp")}</p>
      <div className="overflow-hidden rounded-[12px] border border-line">
        <table className="w-full text-sm">
          <thead className="bg-background text-xs text-muted"><tr><th className="px-3 py-2 text-start font-normal">{t("i_name")}</th><th className="text-start font-normal">{t("i_companies")}</th><th className="text-start font-normal">{t("i_last")}</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={3} className="px-3 py-4 text-muted">{t("i_none")}</td></tr>}
            {rows.map((r) => (
              <tr key={r.key} className="border-t border-line-soft">
                <td className="px-3 py-2 font-semibold">{INTEGRATIONS.find((i) => i.key === r.key)?.nameAr ?? r.key}</td>
                <td className="tabular-nums">{fmt.number(r.companies)}</td>
                <td className="text-muted">{fmt.relativeTime(new Date(r.last_at))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">{t("i_live", { list: live.map((i) => i.nameAr).join("، ") })}</p>
    </div>
  );
}
