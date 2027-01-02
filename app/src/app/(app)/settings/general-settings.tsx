"use client";
import { CountrySelect } from "@/components/country-select";
import { COUNTRY, type CountryCode } from "@/lib/settings/country";
import { DATE_FORMATS, writeDay, type DateFormat } from "@/lib/dates";
import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SettingsTabs, type SettingsTab } from "@/components/settings-tabs";
import type { CompanySettings } from "@/lib/settings/company";
import { testCompanyMailAction, saveSettingsSectionAction, uploadLogoAction, type SectionResult } from "./actions";

type Person = { id: string; name: string };
type Section = keyof CompanySettings;
const DAY_KEYS = ["sat", "sun", "mon", "tue", "wed", "thu", "fri"] as const; // the office's week starts Saturday
const ZONES = ["Asia/Dubai", "Asia/Muscat", "Asia/Riyadh", "Asia/Qatar", "Asia/Kuwait", "Asia/Bahrain"];
const CURRENCIES = ["AED", "OMR", "SAR", "QAR", "KWD", "BHD", "USD"] as const;

const input = "h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand";
const label = "grid gap-1 text-sm";
const nameCls = "font-semibold";

/** General settings from the design: one card per section, each saved on its own. */
export function GeneralSettings({ initial, people }: { initial: CompanySettings; people: Person[] }) {
  const t = useTranslations("settings.general");
  const m = useTranslations("settings.menu");
  const tabs: SettingsTab[] = [
    { id: "company", title: t("company_title"), sub: m("general_d"), icon: "building", dot: initial.company.legalNameAr || initial.company.legalNameEn ? undefined : "warn" },
    { id: "region", title: t("region_title"), sub: m("region_d"), icon: "clockface" },
    { id: "customers", title: t("customers_title"), sub: m("customers_d"), icon: "assign" },
    { id: "complaints", title: t("complaints_title"), sub: m("complaints_d"), icon: "shield" },
    { id: "rating", title: t("rating_title"), sub: m("rating_d"), icon: "star", dot: initial.rating.reviewLink ? undefined : "warn" },
    { id: "campaigns", title: t("campaigns_title"), sub: m("campaigns_d"), icon: "campaigns" },
    { id: "mail", title: t("mail_title"), sub: m("mail_d"), icon: "mail" },
  ];
  return (
    <div className="flex max-w-6xl flex-col gap-5">
      <div>
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="text-sm text-muted">{t("help")}</p>
      </div>
      <SettingsTabs tabs={tabs} label={t("jump")}>
        {{
          company: <CompanyCard initial={initial.company} />,
          region: <RegionCard initial={initial.region} />,
          customers: <CustomersCard initial={initial.customers} people={people} />,
          complaints: <ComplaintsCard initial={initial.complaints} people={people} />,
          rating: <RatingCard initial={initial.rating} people={people} />,
          campaigns: <CampaignsCard initial={initial.campaigns} />,
          mail: <MailCard initial={initial.mail} />,
        }}
      </SettingsTabs>
    </div>
  );
}

/** A section card: title, help line, fields, its own save button and result line. */
function useSection<T>(section: Section, initial: T) {
  const [value, setValue] = useState<T>(initial);
  const [result, setResult] = useState<SectionResult | null>(null);
  const [pending, start] = useTransition();
  const set = (patch: Partial<T>) => {
    setValue((v) => ({ ...v, ...patch }));
    setResult(null);
  };
  const save = (v: unknown = value) => start(async () => setResult(await saveSettingsSectionAction(section, v)));
  return { value, set, setValue, save, pending, result };
}

function Card({ id, title, help, children, onSave, pending, result }: { id: string; title: string; help: string; children: React.ReactNode; onSave: () => void; pending: boolean; result: SectionResult | null }) {
  const t = useTranslations("settings.general");
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-16 rounded-[14px] border border-line bg-surface p-5">
      <h2 id={`${id}-title`} className="text-lg font-semibold">{title}</h2>
      <p className="mb-4 text-sm text-muted">{help}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
        className="grid gap-4"
      >
        {children}
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={pending} className="h-10 rounded-[10px] bg-brand px-5 text-sm font-semibold text-brand-ink disabled:opacity-60">{pending ? t("saving") : t("save")}</button>
          {result?.ok && <span role="status" className="text-sm text-green-700">{t("saved")}</span>}
          {result && !result.ok && !result.field && <span role="alert" className="text-sm text-danger">{errorText(t, result.error)}</span>}
        </div>
      </form>
    </section>
  );
}

function errorText(t: ReturnType<typeof useTranslations>, e: string) {
  const known: Record<string, string> = {
    "must start with https://": t("err_https"),
    "invalid email": t("err_email"),
    "15 digits": t("err_trn"),
    "at least 7 days": t("err_archive"),
    "closing time must be after opening": t("err_hours"),
    "shortest wait must not exceed the longest": t("err_interval"),
    "server and user are needed": t("err_mail"),
    "not allowed": t("err_forbidden"),
  };
  return known[e] ?? t("err_generic");
}

function FieldError({ field, result }: { field: string; result: SectionResult | null }) {
  const t = useTranslations("settings.general");
  if (!result || result.ok || result.field !== field) return null;
  return <span role="alert" className="text-xs text-danger">{errorText(t, result.error)}</span>;
}

/** Searchable checklist of employees. */
function People({ legend, value, onChange, people }: { legend: string; value: string[]; onChange: (v: string[]) => void; people: Person[] }) {
  const t = useTranslations("settings.general");
  const [q, setQ] = useState("");
  const shown = people.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <fieldset className="grid gap-2 text-sm">
      <legend className={`${nameCls} mb-1`}>{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {value.length === 0 && <span className="text-subtle">{t("nobody")}</span>}
        {value.map((id) => (
          <span key={id} className="flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-0.5 text-brand">
            {people.find((p) => p.id === id)?.name ?? id}
            <button type="button" aria-label={t("remove", { name: people.find((p) => p.id === id)?.name ?? id })} onClick={() => onChange(value.filter((x) => x !== id))} className="text-brand/70 hover:text-brand">
              ×
            </button>
          </span>
        ))}
      </div>
      {people.length > 8 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("searchPeople")} aria-label={`${legend}: ${t("searchPeople")}`} className={`${input} h-9 max-w-xs`} />}
      <div className="flex max-h-40 flex-wrap gap-x-4 gap-y-1.5 overflow-y-auto">
        {shown.map((p) => (
          <label key={p.id} className="flex items-center gap-1.5">
            <input type="checkbox" checked={value.includes(p.id)} onChange={(e) => onChange(e.target.checked ? [...value, p.id] : value.filter((x) => x !== p.id))} />
            {p.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function CompanyCard({ initial }: { initial: CompanySettings["company"] }) {
  const t = useTranslations("settings.general");
  const s = useSection("company", initial);
  const [logo, setLogo] = useState(initial.logo);
  const [logoMsg, setLogoMsg] = useState<string | null>(null);
  const [uploading, startUpload] = useTransition();
  const text = (k: keyof typeof initial, opts: { dir?: "ltr"; type?: string; wide?: boolean } = {}) => (
    <label className={`${label} ${opts.wide ? "sm:col-span-2" : ""}`}>
      <span className={nameCls}>{t(`company_${k}`)}</span>
      <input type={opts.type ?? "text"} dir={opts.dir} value={String(s.value[k] ?? "")} onChange={(e) => s.set({ [k]: e.target.value } as Partial<typeof initial>)} className={input} />
      <FieldError field={k} result={s.result} />
    </label>
  );
  return (
    <Card id="company" title={t("company_title")} help={t("company_help")} onSave={() => s.save({ ...s.value, logo })} pending={s.pending} result={s.result}>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-line bg-background">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/company/logo?v=${encodeURIComponent(logo)}`} alt={t("company_logo")} className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-xs text-subtle">{t("company_noLogo")}</span>
          )}
        </div>
        <div className="text-sm">
          <span className="block font-semibold">{t("company_logo")}</span>
          <label className="mt-1 inline-flex h-9 cursor-pointer items-center rounded-[10px] border border-line bg-surface px-3 font-semibold hover:border-brand focus-within:border-brand">
            {uploading ? t("saving") : logo ? t("company_changeLogo") : t("company_chooseLogo")}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={uploading}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const f = new FormData();
              f.set("logo", file);
              startUpload(async () => {
                const r = await uploadLogoAction(f);
                if (r.ok && r.path) {
                  setLogo(r.path);
                  setLogoMsg(t("saved"));
                } else setLogoMsg(r.ok ? null : r.error === "up to 2 MB" ? t("err_logoSize") : t("err_logoType"));
              });
            }}
            className="sr-only"
          />
          </label>
          <span className="mt-1 block text-xs text-subtle">{logoMsg ?? t("company_logoHelp")}</span>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {text("legalNameAr")}
        {text("legalNameEn", { dir: "ltr" })}
        {text("licenseNo", { dir: "ltr" })}
        {text("trn", { dir: "ltr" })}
        {text("phone", { dir: "ltr", type: "tel" })}
        {text("email", { dir: "ltr", type: "email" })}
        {text("website", { dir: "ltr" })}
        {text("address", { wide: true })}
      </div>
    </Card>
  );
}

function RegionCard({ initial }: { initial: CompanySettings["region"] }) {
  const t = useTranslations("settings.general");
  const locale = useLocale();
  const s = useSection("region", initial);
  const wh = s.value.workingHours;
  const setDay = (d: (typeof DAY_KEYS)[number], patch: Partial<(typeof wh)["sun"]>) => s.set({ workingHours: { ...wh, [d]: { ...wh[d], ...patch } } });
  return (
    <Card id="region" title={t("region_title")} help={t("region_help")} onSave={() => s.save()} pending={s.pending} result={s.result}>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className={label}>
          <span className={nameCls}>{t("region_country")}</span>
          <CountrySelect
            locale={locale}
            value={s.value.country}
            onChange={(e) => {
              const c = e.target.value as CountryCode;
              s.set(c === "OTHER" ? { country: c } : { country: c, currency: COUNTRY[c].currency as typeof s.value.currency, timeZone: COUNTRY[c].timeZone });
            }}
            className={input}
          />
          <span className="text-xs text-muted">{t("region_countryHelp")}</span>
        </label>
        <label className={label}>
          <span className={nameCls}>{t("region_timeZone")}</span>
          <select value={s.value.timeZone} onChange={(e) => s.set({ timeZone: e.target.value })} className={input}>
            {ZONES.map((z) => <option key={z} value={z}>{t(`zone_${z.split("/")[1]}`)}</option>)}
          </select>
        </label>
        <label className={label}>
          <span className={nameCls}>{t("region_currency")}</span>
          <select value={s.value.currency} onChange={(e) => s.set({ currency: e.target.value as (typeof CURRENCIES)[number] })} className={input}>
            {CURRENCIES.map((c) => <option key={c} value={c}>{t(`currency_${c}`)}</option>)}
          </select>
        </label>
        <label className={label}>
          <span className={nameCls}>{t("region_locale")}</span>
          <select value={s.value.defaultLocale} onChange={(e) => s.set({ defaultLocale: e.target.value as "ar" | "en" })} className={input}>
            <option value="ar">العربية</option>
            <option value="en">English</option>
          </select>
        </label>
        <label className={label}>
          <span className={nameCls}>{t("region_dateFormat")}</span>
          <select value={s.value.dateFormat} onChange={(e) => s.set({ dateFormat: e.target.value as DateFormat })} className={input}>
            {DATE_FORMATS.map((f) => <option key={f} value={f}>{`${writeDay("2026-12-31", f)}  (${f})`}</option>)}
          </select>
          <span className="text-xs text-muted">{t("region_dateFormatHelp")}</span>
        </label>
      </div>
      {s.value.currency !== initial.currency && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{t("region_currencyChange", { from: initial.currency, to: s.value.currency })}</p>}
      <fieldset className="grid gap-2">
        <legend className={`${nameCls} mb-1 text-sm`}>{t("region_hours")}</legend>
        <p className="text-xs text-muted">{t("region_hoursHelp")}</p>
        <label className="my-1 flex items-start gap-2.5 rounded-[10px] border border-line-soft bg-background p-3 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4" checked={s.value.sendInHoursOnly !== false} onChange={(e) => s.set({ sendInHoursOnly: e.target.checked })} />
          <span>
            <span className="block font-semibold">{t("region_sendInHours")}</span>
            <span className="text-xs text-muted">{s.value.sendInHoursOnly !== false ? t("region_sendInHoursOn") : t("region_sendInHoursOff")}</span>
          </span>
        </label>
        <div>
          <table className="stack text-sm">
            <tbody>
              {DAY_KEYS.map((d) => (
                <tr key={d} className="border-b border-line-soft last:border-0">
                  <td className="stack-main w-28 py-1.5 pe-3 font-medium">{t(`day_${d}`)}</td>
                  <td className="stack-pick py-1.5 pe-3">
                    <label className="flex items-center gap-1.5">
                      <input type="checkbox" checked={wh[d].open} onChange={(e) => setDay(d, { open: e.target.checked })} />
                      {wh[d].open ? t("open") : t("closed")}
                    </label>
                  </td>
                  <td className="py-1.5">
                    <span className={`flex items-center gap-2 ${wh[d].open ? "" : "opacity-40"}`} dir="ltr">
                      <input type="time" aria-label={`${t(`day_${d}`)}: ${t("from")}`} value={wh[d].from} disabled={!wh[d].open} onChange={(e) => setDay(d, { from: e.target.value })} className={`${input} h-9 w-28`} />
                      –
                      <input type="time" aria-label={`${t(`day_${d}`)}: ${t("to")}`} value={wh[d].to} disabled={!wh[d].open} onChange={(e) => setDay(d, { to: e.target.value })} className={`${input} h-9 w-28`} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          onClick={() => s.set({ workingHours: Object.fromEntries(DAY_KEYS.map((d) => [d, d === "fri" ? wh.fri : { ...wh.sat }])) as typeof wh })}
          className="justify-self-start text-sm text-brand underline"
        >
          {t("copySaturday")}
        </button>
        <FieldError field="workingHours" result={s.result} />
      </fieldset>
    </Card>
  );
}

function CustomersCard({ initial, people }: { initial: CompanySettings["customers"]; people: Person[] }) {
  const t = useTranslations("settings.general");
  const s = useSection("customers", initial);
  return (
    <Card id="customers" title={t("customers_title")} help={t("customers_help")} onSave={() => s.save()} pending={s.pending} result={s.result}>
      <label className={`${label} max-w-sm`}>
        <span className={nameCls}>{t("customers_defaultAssignee")}</span>
        <select value={s.value.defaultAssignee ?? ""} onChange={(e) => s.set({ defaultAssignee: e.target.value || null })} className={input}>
          <option value="">{t("nobodyQueue")}</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <span className="text-xs text-muted">{t("customers_defaultAssigneeHelp")}</span>
      </label>
      <People legend={t("customers_intakeAlert")} value={s.value.intakeAlertUsers} onChange={(v) => s.set({ intakeAlertUsers: v })} people={people} />
      <fieldset className="grid gap-1.5 text-sm">
        <legend className={`${nameCls} mb-1`}>{t("customers_duplicate")}</legend>
        {(["phone", "email", "both", "allow"] as const).map((r) => (
          <label key={r} className="flex items-center gap-2">
            <input type="radio" name="dup" checked={s.value.duplicateRule === r} onChange={() => s.set({ duplicateRule: r })} />
            {t(`dup_${r}`)}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.value.autoArchive} onChange={(e) => s.set({ autoArchive: e.target.checked })} />
          <span className={nameCls}>{t("customers_autoArchive")}</span>
        </label>
        <label className={`${label} w-48 ${s.value.autoArchive ? "" : "opacity-50"}`}>
          <span className={nameCls}>{t("customers_archiveDays")}</span>
          <input type="number" min={7} max={3650} dir="ltr" value={s.value.archiveDays} disabled={!s.value.autoArchive} onChange={(e) => s.set({ archiveDays: Number(e.target.value) })} className={input} />
          <FieldError field="archiveDays" result={s.result} />
        </label>
      </div>
      <p className="-mt-2 text-xs text-muted">{t("customers_archiveHelp")}</p>
    </Card>
  );
}

function ComplaintsCard({ initial, people }: { initial: CompanySettings["complaints"]; people: Person[] }) {
  const t = useTranslations("settings.general");
  const s = useSection("complaints", initial);
  return (
    <Card id="complaints" title={t("complaints_title")} help={t("complaints_help")} onSave={() => s.save()} pending={s.pending} result={s.result}>
      <People legend={t("watch_sales")} value={s.value.sales} onChange={(v) => s.set({ sales: v })} people={people} />
      <People legend={t("watch_admin")} value={s.value.admin} onChange={(v) => s.set({ admin: v })} people={people} />
      <People legend={t("watch_general")} value={s.value.general} onChange={(v) => s.set({ general: v })} people={people} />
    </Card>
  );
}

function RatingCard({ initial, people }: { initial: CompanySettings["rating"]; people: Person[] }) {
  const t = useTranslations("settings.general");
  const s = useSection("rating", initial);
  return (
    <Card id="rating" title={t("rating_title")} help={t("rating_help")} onSave={() => s.save()} pending={s.pending} result={s.result}>
      <label className={label}>
        <span className={nameCls}>{t("rating_reviewLink")}</span>
        <input dir="ltr" value={s.value.reviewLink} placeholder="https://g.page/r/…" onChange={(e) => s.set({ reviewLink: e.target.value })} className={input} />
        <span className="text-xs text-muted">{t("rating_reviewLinkHelp")}</span>
        <FieldError field="reviewLink" result={s.result} />
      </label>
      <label className={`${label} w-56`}>
        <span className={nameCls}>{t("rating_good")}</span>
        <select value={s.value.goodRating} onChange={(e) => s.set({ goodRating: Number(e.target.value) })} className={input}>
          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{t("rating_goodOption", { n })}</option>)}
        </select>
      </label>
      <People legend={t("rating_lowAlert")} value={s.value.lowRatingAlertUsers} onChange={(v) => s.set({ lowRatingAlertUsers: v })} people={people} />
    </Card>
  );
}

function CampaignsCard({ initial }: { initial: CompanySettings["campaigns"] }) {
  const t = useTranslations("settings.general");
  const s = useSection("campaigns", initial);
  const [words, setWords] = useState(initial.optOutKeywords.join("، "));
  const num = (k: "batchSize" | "intervalMin" | "intervalMax" | "dailyCap" | "newChatsPerDay" | "newChatGapSec" | "newChatMaxUnanswered", min: number, max: number) => (
    <label className={label}>
      <span className={nameCls}>{t(`campaigns_${k}`)}</span>
      <input type="number" dir="ltr" min={min} max={max} value={s.value[k]} onChange={(e) => s.set({ [k]: Number(e.target.value) } as Partial<typeof initial>)} className={input} />
      <FieldError field={k} result={s.result} />
    </label>
  );
  return (
    <Card
      id="campaigns"
      title={t("campaigns_title")}
      help={t("campaigns_help")}
      onSave={() => s.save({ ...s.value, optOutKeywords: words.split(/[,،\n]/).map((w) => w.trim()).filter(Boolean) })}
      pending={s.pending}
      result={s.result}
    >
      <div className="grid gap-4 sm:grid-cols-4">
        {num("batchSize", 1, 50)}
        {num("intervalMin", 1, 240)}
        {num("intervalMax", 1, 240)}
        {num("dailyCap", 1, 5000)}
      </div>
      <p className="-mt-2 text-xs text-muted">{t("campaigns_summary", { n: s.value.batchSize, a: s.value.intervalMin, b: s.value.intervalMax, cap: s.value.dailyCap })}</p>
      <div className="border-t border-line-soft pt-4">
        <h3 className="font-semibold">{t("firstContact")}</h3>
        <p className="text-sm text-muted">{t("firstContactHelp")}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {num("newChatsPerDay", 1, 200)}
        {num("newChatGapSec", 0, 600)}
        {num("newChatMaxUnanswered", 1, 10)}
      </div>
      <label className={label}>
        <span className={nameCls}>{t("campaigns_optOut")}</span>
        <input value={words} onChange={(e) => setWords(e.target.value)} className={input} />
        <span className="text-xs text-muted">{t("campaigns_optOutHelp")}</span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        {(["optOutLineAr", "optOutLineEn"] as const).map((k) => (
          <label key={k} className={label}>
            <span className={nameCls}>{t(`campaigns_${k}`)}</span>
            <input value={s.value[k]} maxLength={200} dir={k === "optOutLineEn" ? "ltr" : undefined} placeholder={t(`campaigns_${k}Ph`)} onChange={(e) => s.set({ [k]: e.target.value } as Partial<typeof initial>)} className={input} />
          </label>
        ))}
      </div>
      <p className="-mt-2 text-xs text-muted">{t("campaigns_optOutLineHelp")}</p>
    </Card>
  );
}

function MailCard({ initial }: { initial: CompanySettings["mail"] }) {
  const t = useTranslations("settings.general");
  const { hasPassword, ...rest } = initial;
  const s = useSection("mail", { ...rest, provider: rest.provider ?? "smtp", password: "" });
  const own = initial.mode === "own";
  const gmail = s.value.provider === "gmail";
  const [test, setTest] = useState<string | null>(null);
  const [testing, startTest] = useTransition();
  const remove = () => {
    const v = { ...s.value, host: "", user: "", from: "", password: "" };
    s.setValue(v);
    s.save(v);
  };
  return (
    <Card id="mail" title={t("mail_title")} help={t("mail_help")} onSave={() => s.save()} pending={s.pending} result={s.result}>
      <p className={`rounded-[10px] px-3 py-2 text-sm ${own ? "bg-teal-50 text-brand" : "bg-line-soft text-muted"}`}>
        {own ? t("mail_usingOwn", { user: initial.user }) : t("mail_usingPlatform")}
      </p>
      <fieldset className="flex flex-wrap gap-4 text-sm">
        <legend className="mb-1.5 font-semibold">{t("mail_provider")}</legend>
        {(["gmail", "smtp"] as const).map((p) => (
          <label key={p} className="flex items-center gap-2">
            <input type="radio" name="mailprovider" checked={s.value.provider === p} onChange={() => s.set({ provider: p })} />
            {t(`mail_provider_${p}`)}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        {!gmail && (
          <>
            <label className={label}>
              <span className={nameCls}>{t("mail_host")}</span>
              <input dir="ltr" value={s.value.host} placeholder="smtp.example.com" onChange={(e) => s.set({ host: e.target.value })} className={input} />
              <FieldError field="host" result={s.result} />
            </label>
            <label className={label}>
              <span className={nameCls}>{t("mail_port")}</span>
              <input type="number" dir="ltr" value={s.value.port} onChange={(e) => s.set({ port: Number(e.target.value) })} className={input} />
            </label>
          </>
        )}
        <label className={label}>
          <span className={nameCls}>{gmail ? t("mail_gmail") : t("mail_user")}</span>
          <input dir="ltr" type={gmail ? "email" : "text"} autoComplete="off" value={s.value.user} placeholder={gmail ? "office@gmail.com" : ""} onChange={(e) => s.set({ user: e.target.value })} className={input} />
          <FieldError field="user" result={s.result} />
        </label>
        <label className={label}>
          <span className={nameCls}>{t("mail_password")}</span>
          <input type="password" dir="ltr" autoComplete="new-password" value={s.value.password} placeholder={hasPassword ? t("mail_passwordSaved") : ""} onChange={(e) => s.set({ password: e.target.value })} className={input} />
          {gmail && <span className="text-xs text-muted">{t("mail_gmailHelp")}</span>}
          <FieldError field="password" result={s.result} />
        </label>
        <label className={`${label} sm:col-span-2`}>
          <span className={nameCls}>{t("mail_from")}</span>
          <input dir="ltr" value={s.value.from} placeholder="Office <office@example.com>" onChange={(e) => s.set({ from: e.target.value })} className={input} />
        </label>
      </div>
      {own && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <button
            type="button"
            disabled={testing}
            onClick={() => startTest(async () => { const r = await testCompanyMailAction(); setTest(r.ok ? t("mail_testOk") : r.error); })}
            className="h-9 rounded-[10px] border border-line px-3 font-semibold"
          >
            {t("mail_test")}
          </button>
          <button type="button" onClick={remove} className="h-9 rounded-[10px] px-3 font-semibold text-danger">{t("mail_remove")}</button>
          {test && <span role="status">{test}</span>}
        </div>
      )}
    </Card>
  );
}
