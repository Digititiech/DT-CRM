"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { VariableText } from "@/components/variable-text";
import { startHoursAction, startNumberAction, startTemplateAction } from "./actions";

type Day = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";

function useSave(next: string) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return {
    error,
    pending,
    save: (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
      start(async () => {
        setError(null);
        const r = await fn();
        if (!r.ok) return setError(r.error);
        router.push(next);
        router.refresh();
      }),
  };
}

export function HoursStep({ next, days, open, from, to }: { next: string; days: Day[]; open: Day[]; from: string; to: string }) {
  const t = useTranslations("start");
  const g = useTranslations("settings.general");
  const [on, setOn] = useState<Day[]>(open);
  const [h, setH] = useState({ from, to });
  const { error, pending, save } = useSave(next);
  const bad = h.from >= h.to;
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => (e.preventDefault(), save(() => startHoursAction({ days: on, ...h })))}>
      <div>
        <h2 className="text-lg font-bold">{t("step_hours")}</h2>
        <p className="text-sm text-muted">{t("hoursHelp")}</p>
      </div>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="mb-2 text-sm font-semibold">{t("workDays")}</legend>
        {days.map((d) => (
          <label key={d} className={`flex h-10 cursor-pointer items-center gap-2 rounded-[10px] border px-3 text-sm ${on.includes(d) ? "border-brand bg-brand-soft font-semibold text-brand-dark" : "border-line"}`}>
            <input type="checkbox" checked={on.includes(d)} onChange={(e) => setOn(e.target.checked ? [...on, d] : on.filter((x) => x !== d))} className="accent-brand" />
            {g(`day_${d}`)}
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-4">
        {(["from", "to"] as const).map((k) => (
          <label key={k} className="flex flex-col gap-1.5 text-sm">{g(k)}<input type="time" required value={h[k]} onChange={(e) => setH({ ...h, [k]: e.target.value })} className={`${inputCls} w-36`} /></label>
        ))}
      </div>
      {bad && <p role="alert" className="text-sm text-danger">{t("hoursOrder")}</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <button disabled={pending || !on.length || bad} className={`${btnCls} self-start`}>{t("saveNext")}</button>
    </form>
  );
}

export function NumberStep() {
  const t = useTranslations("start");
  const g = useTranslations("settings");
  return (
    <ActionForm action={startNumberAction} className="grid max-w-md gap-3">
      <label className="grid gap-1.5 text-sm">{t("numberName")}<input name="label" required maxLength={80} placeholder={t("numberNamePh")} className={inputCls} /></label>
      <label className="grid gap-1.5 text-sm">
        {t("numberUse")}
        <select name="type" className={inputCls}>
          <option value="sales">{g("types.sales")}</option>
          <option value="customer_service">{g("types.customer_service")}</option>
        </select>
      </label>
      <button className={`${btnCls} justify-self-start`}>{t("numberAdd")}</button>
    </ActionForm>
  );
}

export function TemplateStep({ next, saved }: { next: string; saved: string[] }) {
  const t = useTranslations("start");
  const router = useRouter();
  const [v, setV] = useState({ name: t("templateName"), bodyAr: "", bodyEn: "" });
  const { error, pending, save } = useSave(next);
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => (e.preventDefault(), save(() => startTemplateAction(v)))}>
      <div>
        <h2 className="text-lg font-bold">{t("step_template")}</h2>
        <p className="text-sm text-muted">{t("templateHelp")}</p>
      </div>
      {saved.length > 0 && <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{t("templateSaved", { names: saved.join("، ") })}</p>}
      <label className="flex max-w-md flex-col gap-1.5 text-sm">{t("templateTitle")}<input required value={v.name} maxLength={120} onChange={(e) => setV({ ...v, name: e.target.value })} className={inputCls} /></label>
      <div className="grid gap-1 text-sm"><span>{t("templateAr")}</span><VariableText label={t("templateAr")} rows={4} value={v.bodyAr} onChange={(bodyAr) => setV({ ...v, bodyAr })} /></div>
      <div className="grid gap-1 text-sm"><span>{t("templateEn")}</span><VariableText label={t("templateEn")} rows={3} dir="ltr" value={v.bodyEn} onChange={(bodyEn) => setV({ ...v, bodyEn })} /></div>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending || !v.name.trim() || (!v.bodyAr.trim() && !v.bodyEn.trim())} className={btnCls}>{t("saveNext")}</button>
        <button type="button" onClick={() => router.push(next)} className="h-10 text-sm text-muted underline">{t("skip")}</button>
      </div>
    </form>
  );
}
