"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CountrySelect } from "@/components/country-select";
import { countryOfCurrency } from "@/lib/settings/country";
import { useRegion } from "@/lib/use-region";
import { inputCls } from "@/components/ui-classes";
import { convertProspectAction } from "@/app/platform/actions";

/** On a prospect card in the platform's own CRM: turn the won deal into a company on the platform. */
export function ConvertProspect(p: { id: string; name: string; ownerName: string; ownerEmail: string; plans: { key: string; name: string }[]; plan: string; trialDays: number }) {
  const t = useTranslations("house.convert");
  const locale = useLocale();
  const { currency } = useRegion();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-[12px] border border-brand/30 bg-brand-soft px-4 py-3 text-sm">
        <span className="flex-1">{t("hint")}</span>
        <button type="button" onClick={() => setOpen(true)} className="h-10 rounded-[10px] bg-brand px-4 font-semibold text-brand-ink">{t("open")}</button>
      </div>
    );
  return (
    <form
      className="grid gap-3 rounded-[12px] border border-brand/30 bg-surface p-4 text-sm md:grid-cols-2"
      action={(f) =>
        start(async () => {
          setErr(null);
          const r = await convertProspectAction(p.id, f);
          if (r.ok) router.refresh();
          else setErr(r.error);
        })
      }
    >
      <div className="md:col-span-2">
        <div className="font-bold">{t("title")}</div>
        <p className="text-muted">{t("body")}</p>
      </div>
      <label className="grid gap-1">{t("name")}<input name="name" required defaultValue={p.name} className={inputCls} /></label>
      <label className="grid gap-1">{t("slug")}<input name="slug" dir="ltr" placeholder="acme" className={inputCls} /></label>
      <label className="grid gap-1">{t("country")}<CountrySelect locale={locale} defaultValue={countryOfCurrency(currency)} className={inputCls} /></label>
      <label className="grid gap-1">{t("ownerName")}<input name="ownerName" required defaultValue={p.ownerName} className={inputCls} /></label>
      <label className="grid gap-1">{t("ownerEmail")}<input name="ownerEmail" type="email" required dir="ltr" defaultValue={p.ownerEmail} className={inputCls} /></label>
      <label className="grid gap-1">{t("plan")}
        <select name="plan" defaultValue={p.plan} className={inputCls}>{p.plans.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}</select>
      </label>
      <label className="grid gap-1">{t("trial")}<input name="trialDays" type="number" min={0} max={90} defaultValue={p.trialDays} className={inputCls} /></label>
      <div className="flex flex-wrap items-center gap-2 md:col-span-2">
        <button disabled={pending} className="h-10 rounded-[10px] bg-brand px-5 font-semibold text-brand-ink disabled:opacity-50">{pending ? t("working") : t("create")}</button>
        <button type="button" onClick={() => setOpen(false)} className="h-10 px-3 text-muted">{t("cancel")}</button>
        <span className="text-xs text-muted">{t("after")}</span>
      </div>
      {err && <p role="alert" className="text-danger md:col-span-2">{err}</p>}
    </form>
  );
}
