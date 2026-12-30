"use client";
import { DateInput } from "@/components/date-input";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { inputCls } from "@/components/ui-classes";
import type { PlatformConfig, ConfigSection } from "@/lib/platform/config";
import { removePlatformLogoAction, saveConfigAction, uploadPlatformLogoAction } from "./actions";
import { privacyTemplate, termsTemplate } from "@/lib/platform/legal-templates";

const TIME_ZONES = ["Asia/Dubai", "Asia/Muscat", "Asia/Riyadh", "Asia/Qatar", "Asia/Bahrain", "Asia/Kuwait", "Africa/Cairo", "Asia/Amman", "Europe/London", "UTC"];

/** One labelled row: label + help on one side, the control on the other. */
function Row({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2 border-b border-line-soft py-4 last:border-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-6">
      <div>
        <div className="text-sm font-semibold">{label}</div>
        {help && <p className="mt-0.5 text-xs leading-relaxed text-muted">{help}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function Num({ value, onChange, min, max, unit, label }: { value: number; onChange: (n: number) => void; min: number; max: number; unit?: string; label: string }) {
  return (
    <span className="flex items-center gap-2">
      <input type="number" aria-label={label} min={min} max={max} value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(Math.floor(Number(e.target.value)))} className={`${inputCls} !w-28 tabular-nums`} />
      {unit && <span className="text-sm text-muted">{unit}</span>}
    </span>
  );
}

/** Save bar shared by every section: shows unsaved changes, the result, and the reason when it fails. */
function useSection<K extends ConfigSection>(section: K, initial: PlatformConfig[K]) {
  const [v, setV] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const t = useTranslations("platform.config");
  const dirty = JSON.stringify(v) !== JSON.stringify(saved);
  const set = <F extends keyof PlatformConfig[K]>(k: F, x: PlatformConfig[K][F]) => {
    setMsg(null);
    setV((p) => ({ ...p, [k]: x }));
  };
  const bar = (
    <div className="sticky bottom-0 -mx-5 -mb-5 mt-2 flex flex-wrap items-center gap-3 rounded-b-[14px] border-t border-line bg-surface/95 px-5 py-3 backdrop-blur">
      <button
        type="button"
        disabled={!dirty || pending}
        onClick={() =>
          start(async () => {
            const r = await saveConfigAction(section, v);
            if (r.ok) {
              setSaved(v);
              setMsg({ ok: true, text: t("saved") });
              router.refresh();
            } else setMsg({ ok: false, text: t("error", { field: r.error }) });
          })
        }
        className="h-10 rounded-[10px] bg-brand px-5 text-sm font-semibold text-brand-ink hover:bg-brand-dark disabled:opacity-40"
      >
        {pending ? t("saving") : t("save")}
      </button>
      {dirty && (
        <button type="button" onClick={() => { setV(saved); setMsg(null); }} className="h-10 rounded-[10px] px-3 text-sm text-muted hover:text-foreground">
          {t("undo")}
        </button>
      )}
      {dirty && !msg && <span className="text-xs text-amber-700">{t("unsaved")}</span>}
      {msg && <span role="status" className={`text-sm ${msg.ok ? "text-green-700" : "text-danger"}`}>{msg.text}</span>}
    </div>
  );
  return { v, set, bar, t };
}

export function GeneralForm({ initial }: { initial: PlatformConfig["general"] }) {
  const { v, set, bar, t } = useSection("general", initial);
  return (
    <div>
      <Row label={t("g_name")} help={t("g_nameHelp")}>
        <input value={v.name} onChange={(e) => set("name", e.target.value)} maxLength={60} className={inputCls} />
      </Row>
      <Row label={t("g_email")} help={t("g_emailHelp")}>
        <input type="email" dir="ltr" value={v.supportEmail} onChange={(e) => set("supportEmail", e.target.value)} placeholder="support@example.com" className={inputCls} />
      </Row>
      <Row label={t("g_phone")} help={t("g_phoneHelp")}>
        <input dir="ltr" value={v.supportPhone} onChange={(e) => set("supportPhone", e.target.value)} placeholder="+971 50 000 0000" className={inputCls} />
      </Row>
      <Row label={t("g_site")}>
        <input type="url" dir="ltr" value={v.website} onChange={(e) => set("website", e.target.value)} placeholder="https://" className={inputCls} />
      </Row>
      {bar}
    </div>
  );
}

type Words = { title: string; description: string };
/** Search engines: the words shown in results, with a live preview, ownership codes and an on/off switch. */
export function SeoForm({ initial, ready, site, logo }: { initial: PlatformConfig["seo"]; ready: { ar: Words; en: Words }; site: string; logo: string | null }) {
  const { v, set, bar, t } = useSection("seo", initial);
  const host = site.replace(/^https?:\/\//, "");
  const pv = `?v=${encodeURIComponent(logo ?? "0")}`;
  return (
    <div>
      <Row label={t("se_index")} help={t("se_indexHelp")}>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.index} onChange={(e) => set("index", e.target.checked)} /> {t(v.index ? "se_on" : "se_off")}</label>
      </Row>
      {(["ar", "en"] as const).map((l) => {
        const [tk, dk] = l === "ar" ? (["titleAr", "descAr"] as const) : (["titleEn", "descEn"] as const);
        const title = v[tk] || ready[l].title, desc = v[dk] || ready[l].description;
        const dir = l === "ar" ? "rtl" : "ltr";
        return (
          <section key={l} className="grid gap-4 border-b border-line-soft py-4 md:grid-cols-2 md:gap-6">
            <div className="flex flex-col gap-3 text-sm">
              <h3 className="font-semibold">{t(`se_lang_${l}`)}</h3>
              <label className="grid gap-1">
                <span className="flex justify-between text-xs text-muted">{t("se_title")}<span className="tabular-nums">{title.length}/60</span></span>
                <input dir={dir} maxLength={90} value={v[tk]} onChange={(e) => set(tk, e.target.value)} placeholder={ready[l].title} className={inputCls} />
              </label>
              <label className="grid gap-1">
                <span className="flex justify-between text-xs text-muted">{t("se_desc")}<span className="tabular-nums">{desc.length}/160</span></span>
                <textarea dir={dir} maxLength={300} rows={3} value={v[dk]} onChange={(e) => set(dk, e.target.value)} placeholder={ready[l].description} className={`${inputCls} !h-auto py-2`} />
              </label>
              <p className="text-xs text-muted">{t("se_empty")}</p>
            </div>
            <div className="flex flex-col gap-3">
              <div dir={dir} lang={l} className="rounded-[12px] border border-line bg-white p-4 text-gray-900">
                <div dir="ltr" className={`text-xs text-gray-600 ${l === "ar" ? "text-end" : ""}`}>{host}{l === "en" ? " › en" : ""}</div>
                <div className="mt-1 line-clamp-1 text-lg text-[#1a0dab]">{title}</div>
                <div className="mt-1 line-clamp-2 text-sm leading-6 text-gray-700">{desc}</div>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/og/${l}.png${pv}`} alt={t("se_image")} width={1200} height={630} className="h-auto w-full rounded-[12px] border border-line" />
            </div>
          </section>
        );
      })}
      <Row label={t("se_google")} help={t("se_googleHelp")}>
        <input dir="ltr" value={v.google} onChange={(e) => set("google", e.target.value)} placeholder='<meta name="google-site-verification" content="…">' className={inputCls} />
      </Row>
      <Row label={t("se_bing")}>
        <input dir="ltr" value={v.bing} onChange={(e) => set("bing", e.target.value)} placeholder='<meta name="msvalidate.01" content="…">' className={inputCls} />
      </Row>
      <Row label={t("se_map")} help={t("se_mapHelp")}>
        <a dir="ltr" href={`${site}/sitemap.xml`} target="_blank" rel="noreferrer" className="break-all text-sm text-brand">{site}/sitemap.xml</a>
      </Row>
      {bar}
    </div>
  );
}

export function NewCompanyForm({ initial, plans }: { initial: PlatformConfig["newCompany"]; plans: { key: string; name: string }[] }) {
  const { v, set, bar, t } = useSection("newCompany", initial);
  return (
    <div>
      <h3 className="pt-2 text-xs font-semibold text-muted">{t("n_service")}</h3>
      <Row label={t("n_plan")} help={t("n_planHelp")}>
        <div className="flex flex-wrap gap-2">
          {plans.map((p) => (
            <label key={p.key} className={`flex h-10 cursor-pointer items-center gap-2 rounded-[10px] border px-4 text-sm ${v.plan === p.key ? "border-brand bg-brand-soft font-semibold text-brand-dark" : "border-line"}`}>
              <input type="radio" name="plan" className="sr-only" checked={v.plan === p.key} onChange={() => set("plan", p.key as typeof v.plan)} />
              {p.name}
            </label>
          ))}
        </div>
      </Row>
      <Row label={t("n_trial")} help={t("n_trialHelp")}>
        <Num label={t("n_trial")} value={v.trialDays} min={0} max={90} unit={t("days")} onChange={(n) => set("trialDays", n)} />
      </Row>
      <h3 className="pt-4 text-xs font-semibold text-muted">{t("n_region")}</h3>
      <Row label={t("n_tz")}>
        <select value={v.timeZone} onChange={(e) => set("timeZone", e.target.value)} className={`${inputCls} !w-auto`} dir="ltr">
          {[...new Set([v.timeZone, ...TIME_ZONES])].map((z) => <option key={z} value={z}>{z}</option>)}
        </select>
      </Row>
      <Row label={t("n_currency")}>
        <select value={v.currency} onChange={(e) => set("currency", e.target.value)} className={`${inputCls} !w-auto`} dir="ltr">
          {[...new Set([v.currency, "AED", "OMR", "SAR", "QAR", "BHD", "KWD", "EGP", "USD"])].map((c) => <option key={c}>{c}</option>)}
        </select>
      </Row>
      <Row label={t("n_locale")}>
        <select value={v.defaultLocale} onChange={(e) => set("defaultLocale", e.target.value as "ar" | "en")} className={`${inputCls} !w-auto`}>
          <option value="ar">العربية</option>
          <option value="en">English</option>
        </select>
      </Row>
      <Row label={t("n_archive")} help={t("n_archiveHelp")}>
        <Num label={t("n_archive")} value={v.archiveDays} min={7} max={3650} unit={t("days")} onChange={(n) => set("archiveDays", n)} />
      </Row>
      <h3 className="pt-4 text-xs font-semibold text-muted">{t("n_campaigns")}</h3>
      <Row label={t("n_batch")} help={t("n_batchHelp")}>
        <Num label={t("n_batch")} value={v.campaignBatch} min={1} max={200} unit={t("messages")} onChange={(n) => set("campaignBatch", n)} />
      </Row>
      <Row label={t("n_wait")}>
        <Num label={t("from")} value={v.campaignWaitMin} min={1} max={240} onChange={(n) => set("campaignWaitMin", n)} />
        <span className="text-sm text-muted">–</span>
        <Num label={t("to")} value={v.campaignWaitMax} min={1} max={240} unit={t("minutes")} onChange={(n) => set("campaignWaitMax", n)} />
      </Row>
      <Row label={t("n_cap")} help={t("n_capHelp")}>
        <Num label={t("n_cap")} value={v.campaignDailyCap} min={1} max={5000} unit={t("perDay")} onChange={(n) => set("campaignDailyCap", n)} />
      </Row>
      <p className="rounded-[10px] bg-background px-3 py-2 text-xs text-muted">{t("n_note")}</p>
      {bar}
    </div>
  );
}

export function BillingForm({ initial, retention }: { initial: PlatformConfig["billing"]; retention: PlatformConfig["retention"] }) {
  const { v, set, bar, t } = useSection("billing", initial);
  const r = useSection("retention", retention);
  return (
    <div className="space-y-6">
      <div>
        <Row label={t("b_notice")} help={t("b_noticeHelp")}>
          <Num label={t("b_notice")} value={v.renewNoticeDays} min={1} max={60} unit={t("days")} onChange={(n) => set("renewNoticeDays", n)} />
        </Row>
        <Row label={t("b_grace")} help={t("b_graceHelp")}>
          <Num label={t("b_grace")} value={v.graceDays} min={0} max={60} unit={t("days")} onChange={(n) => set("graceDays", n)} />
        </Row>
        <ol className="my-3 grid gap-2 text-xs sm:grid-cols-3">
          <li className="rounded-[10px] border border-amber-200 bg-amber-50 p-3 text-amber-900">{t("b_step1", { n: v.renewNoticeDays })}</li>
          <li className="rounded-[10px] border border-red-200 bg-red-50 p-3 text-red-800">{t("b_step2", { n: v.graceDays })}</li>
          <li className="rounded-[10px] border border-line bg-background p-3 text-foreground">{t("b_step3")}</li>
        </ol>
        {bar}
      </div>
      <div className="rounded-[14px] border border-line p-5">
        <h3 className="font-semibold">{t("r_title")}</h3>
        <Row label={t("r_purge")} help={t("r_purgeHelp")}>
          <Num label={t("r_purge")} value={r.v.companyPurgeHours} min={1} max={720} unit={t("hours")} onChange={(n) => r.set("companyPurgeHours", n)} />
        </Row>
        {r.bar}
      </div>
    </div>
  );
}

export function AnnouncementForm({ initial }: { initial: PlatformConfig["announcement"] }) {
  const { v, set, bar, t } = useSection("announcement", initial);
  const tone = { info: "bg-sky-50 text-sky-900", warning: "bg-amber-100 text-amber-950", critical: "bg-red-600 text-white" }[v.tone];
  return (
    <div>
      <Row label={t("a_active")} help={t("a_activeHelp")}>
        <label className="flex cursor-pointer items-center gap-3 text-sm">
          <input type="checkbox" role="switch" checked={v.active} onChange={(e) => set("active", e.target.checked)} className="peer sr-only" />
          <span className="relative h-6 w-11 rounded-full bg-gray-300 transition peer-checked:bg-brand after:absolute after:start-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-5 rtl:peer-checked:after:-translate-x-5" />
          <span className="font-semibold">{v.active ? t("a_on") : t("a_off")}</span>
        </label>
      </Row>
      <Row label={t("a_text")} help={t("a_textHelp")}>
        <textarea value={v.text} onChange={(e) => set("text", e.target.value)} maxLength={400} rows={3} className={`${inputCls} !h-auto py-2`} />
        <span className="w-full text-end text-xs text-subtle tabular-nums">{v.text.length} / 400</span>
      </Row>
      <Row label={t("a_tone")}>
        {(["info", "warning", "critical"] as const).map((k) => (
          <label key={k} className={`flex h-9 cursor-pointer items-center rounded-[10px] border px-3 text-sm ${v.tone === k ? "border-brand font-semibold" : "border-line"}`}>
            <input type="radio" className="sr-only" checked={v.tone === k} onChange={() => set("tone", k)} />
            {t(`a_tone_${k}`)}
          </label>
        ))}
      </Row>
      <Row label={t("a_audience")}>
        <select value={v.audience} onChange={(e) => set("audience", e.target.value as "all" | "admins")} className={`${inputCls} !w-auto`}>
          <option value="all">{t("a_all")}</option>
          <option value="admins">{t("a_admins")}</option>
        </select>
      </Row>
      <Row label={t("a_until")} help={t("a_untilHelp")}>
        <DateInput time value={v.until ?? ""} onChange={(x) => set("until", x || null)} className={`${inputCls} !w-auto`} />
        {v.until && <button type="button" onClick={() => set("until", null)} className="text-xs text-muted hover:text-foreground">{t("a_noEnd")}</button>}
      </Row>
      <div className="py-4">
        <div className="mb-2 text-xs font-semibold text-muted">{t("a_preview")}</div>
        <div className="overflow-hidden rounded-[12px] border border-line">
          <div className="h-6 bg-background" />
          <p className={`px-4 py-2 text-center text-sm ${tone} ${v.active ? "" : "opacity-50"}`}>{v.text || t("a_empty")}</p>
          <div className="h-10 bg-surface" />
        </div>
      </div>
      {bar}
    </div>
  );
}

export function LogoForm({ logo, name }: { logo: string | null; name: string }) {
  const t = useTranslations("platform.config");
  const router = useRouter();
  const [cur, setCur] = useState(logo);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const src = cur ? `/api/platform/logo?v=${encodeURIComponent(cur)}` : null;
  return (
    <Row label={t("l_logo")} help={t("l_logoHelp")}>
      <div className="flex w-full flex-col gap-3">
        <div className="grid grid-cols-2 gap-2">
          {[["bg-white", "l_onLight"], ["bg-gray-900", "l_onDark"]].map(([bg, k]) => (
            <div key={k} className={`flex h-24 flex-col items-center justify-center gap-1 rounded-[12px] border border-line ${bg}`}>
              {src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src} alt={name} className="h-11 w-auto max-w-[80%] object-contain" />
              ) : (
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand font-bold text-white">DT</span>
              )}
              <span className={`text-[11px] ${k === "l_onDark" ? "text-gray-400" : "text-gray-500"}`}>{t(k)}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className={`flex h-10 cursor-pointer items-center rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink ${pending ? "opacity-50" : ""}`}>
            {pending ? t("saving") : cur ? t("l_change") : t("l_upload")}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              disabled={pending}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                const f = new FormData();
                f.set("logo", file);
                setErr(null);
                start(async () => {
                  const r = await uploadPlatformLogoAction(f);
                  if (r.ok) { setCur(r.path); router.refresh(); } else setErr(t(`l_err_${["type", "size", "choose"].includes(r.error) ? r.error : "other"}`));
                });
              }}
            />
          </label>
          {cur && (
            <button type="button" disabled={pending} onClick={() => start(async () => { const r = await removePlatformLogoAction(); if (r.ok) { setCur(null); router.refresh(); } })} className="h-10 rounded-[10px] border border-line px-4 text-sm">
              {t("l_remove")}
            </button>
          )}
          <span className="text-xs text-muted">{t("l_rules")}</span>
        </div>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      </div>
    </Row>
  );
}

export function OperatorForm({ initial }: { initial: PlatformConfig["operator"] }) {
  const { v, set, bar, t } = useSection("operator", initial);
  const f = (k: keyof typeof v, label: string, o: { ltr?: boolean; type?: string; help?: string; ph?: string } = {}) => (
    <Row label={label} help={o.help}>
      <input type={o.type ?? "text"} dir={o.ltr ? "ltr" : undefined} value={v[k]} placeholder={o.ph} onChange={(e) => set(k, e.target.value)} className={inputCls} />
    </Row>
  );
  return (
    <div>
      {f("legalNameAr", t("o_nameAr"), { help: t("o_nameHelp") })}
      {f("legalNameEn", t("o_nameEn"), { ltr: true })}
      {f("licenseNo", t("o_license"), { ltr: true })}
      {f("trn", t("o_trn"), { ltr: true, help: t("o_trnHelp"), ph: "100xxxxxxxxxxx3" })}
      {f("country", t("o_country"), { ph: t("o_countryPh") })}
      <Row label={t("o_address")}>
        <textarea rows={2} value={v.address} onChange={(e) => set("address", e.target.value)} className={`${inputCls} !h-auto py-2`} />
      </Row>
      {f("email", t("o_email"), { ltr: true, type: "email", help: t("o_emailHelp") })}
      {f("phone", t("o_phone"), { ltr: true })}
      {bar}
    </div>
  );
}

export function LegalForm({ initial, vars }: { initial: PlatformConfig["legal"]; vars: { name: string; owner: string; email: string; country: string } }) {
  const { v, set, bar, t } = useSection("legal", initial);
  const [page, setPage] = useState<"privacy" | "terms">("privacy");
  const [lang, setLang] = useState<"Ar" | "En">("Ar");
  const key = `${page}${lang}` as "privacyAr";
  const updated = v[`${page}Updated`];
  const fill = () => {
    if (v[key] && !confirm(t("lg_replace"))) return;
    set(key, (page === "privacy" ? privacyTemplate : termsTemplate)(lang === "Ar" ? "ar" : "en", vars));
  };
  const tab = (on: boolean) => `h-9 rounded-[10px] px-3 text-sm ${on ? "bg-foreground font-semibold text-white" : "text-muted hover:bg-background"}`;
  return (
    <div className="pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-[12px] border border-line p-1">
          {(["privacy", "terms"] as const).map((p) => <button key={p} type="button" onClick={() => setPage(p)} className={tab(page === p)}>{t(`lg_${p}`)}</button>)}
        </div>
        <div className="flex gap-1 rounded-[12px] border border-line p-1">
          {(["Ar", "En"] as const).map((l) => (
            <button key={l} type="button" onClick={() => setLang(l)} className={tab(lang === l)}>
              {l === "Ar" ? "العربية" : "English"}
              {!v[`${page}${l}`] && <span className="ms-1 text-[10px] opacity-60">({t("lg_empty")})</span>}
            </button>
          ))}
        </div>
        <span className="ms-auto text-xs text-subtle">{updated ? t("lg_updated", { date: updated }) : t("lg_never")}</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted">
        <button type="button" onClick={fill} className="h-8 rounded-[8px] border border-line px-3 font-semibold text-foreground hover:border-brand">{t("lg_template")}</button>
        <span>{t("lg_format")}</span>
        {initial[key] && <a href={`/legal/${page}`} target="_blank" rel="noopener" className="ms-auto font-semibold text-brand">{t("lg_open")}</a>}
      </div>
      <textarea
        aria-label={t(`lg_${page}`)}
        dir={lang === "En" ? "ltr" : "rtl"}
        value={v[key]}
        onChange={(e) => set(key, e.target.value)}
        rows={22}
        className="mt-3 w-full rounded-[12px] border border-line bg-surface p-4 font-[inherit] text-sm leading-7 outline-none focus:border-brand"
      />
      <p className="mb-2 rounded-[10px] bg-amber-50 px-3 py-2 text-xs text-amber-900">{t("lg_lawyer")}</p>
      {bar}
    </div>
  );
}
