"use client";
import { useDates } from "@/lib/use-dates";
import { DateInput } from "@/components/date-input";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { inputCls } from "@/components/ui-classes";
import { pauseCompanyAction, reactivateCompanyAction, resumeCompanyAction, stopCompanyAction } from "../../actions";

type Props = {
  id: string;
  name: string;
  status: string;
  pausedAt: string | null;
  resumeAt: string | null;
  pauseExtends: boolean;
  stoppedAt: string | null;
};

/** Pause for a while, resume, stop for good, or bring back: the company's service switch. */
export function LifecyclePanel(p: Props) {
  const t = useTranslations("platform.lifecycle");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<null | "pause" | "stop">(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setErr(null);
      const r = await fn();
      if (r.ok) { setMode(null); router.refresh(); } else setErr(r.error ?? "error");
    });
  const dt = useDates();
  const d = (iso: string | null) => (iso ? dt.day(iso) : "");
  const [tomorrow] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const btn = "h-10 rounded-[10px] px-4 text-sm font-semibold disabled:opacity-50";
  const STEPS = ["active", "paused", "cancelled", "archived"] as const;
  const at = p.status === "trial" || p.status === "suspended" ? "active" : p.status;

  return (
    <section className="rounded-[14px] border border-line bg-surface p-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1">
          <h2 className="font-bold">{t("title")}</h2>
          <p className="text-sm text-muted">{t("help")}</p>
        </div>
      </div>

      <ol className="my-4 grid grid-cols-4 gap-1 text-center text-[11px]">
        {STEPS.map((k) => (
          <li key={k} className={`rounded-[8px] px-1 py-2 ${at === k ? (k === "active" ? "bg-green-100 font-bold text-green-800" : k === "paused" ? "bg-amber-100 font-bold text-amber-900" : "bg-red-100 font-bold text-red-800") : "bg-background text-subtle"}`}>
            {t(`step_${k}`)}
          </li>
        ))}
      </ol>

      {p.status === "paused" && (
        <div className="mb-3 rounded-[12px] border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <div className="font-semibold">{t("pausedSince", { date: d(p.pausedAt) })}</div>
          <div>{p.resumeAt ? t("autoResume", { date: d(p.resumeAt) }) : t("noAutoResume")}</div>
          <div className="text-xs opacity-80">{p.pauseExtends ? t("willExtend") : t("noExtend")}</div>
          <button disabled={pending} onClick={() => run(() => resumeCompanyAction(p.id))} className={`${btn} mt-3 bg-brand text-brand-ink`}>{t("resume")}</button>
        </div>
      )}

      {p.status === "cancelled" && (
        <div className="mb-3 rounded-[12px] border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <div className="font-semibold">{t("stoppedSince", { date: d(p.stoppedAt) })}</div>
          <div>{t("stoppedBody")}</div>
          <button disabled={pending} onClick={() => run(() => reactivateCompanyAction(p.id))} className={`${btn} mt-3 bg-brand text-brand-ink`}>{t("reactivate")}</button>
        </div>
      )}

      {["active", "trial", "suspended"].includes(p.status) && mode === null && (
        <div className="flex flex-wrap gap-2">
          <button disabled={pending} onClick={() => setMode("pause")} className={`${btn} border border-amber-300 bg-amber-50 text-amber-900`}>{t("pause")}</button>
          <button disabled={pending} onClick={() => setMode("stop")} className={`${btn} border border-red-200 text-danger`}>{t("stop")}</button>
          {p.status === "suspended" && <button disabled={pending} onClick={() => run(() => reactivateCompanyAction(p.id))} className={`${btn} bg-brand text-brand-ink`}>{t("reactivate")}</button>}
        </div>
      )}

      {mode === "pause" && (
        <form
          className="grid gap-3 rounded-[12px] border border-amber-200 bg-amber-50/50 p-4 text-sm"
          action={(f) => run(() => pauseCompanyAction(p.id, f))}
        >
          <div className="font-semibold">{t("pauseTitle", { name: p.name })}</div>
          <p className="text-muted">{t("pauseBody")}</p>
          <label className="grid gap-1">{t("resumeOn")}<DateInput name="resumeAt" min={tomorrow} className={`${inputCls} !w-56`} /></label>
          <span className="-mt-2 text-xs text-muted">{t("resumeOnHelp")}</span>
          <label className="flex items-center gap-2"><input type="checkbox" name="extend" defaultChecked /> {t("extend")}</label>
          <div className="flex gap-2">
            <button disabled={pending} className={`${btn} bg-amber-600 text-white`}>{t("pauseNow")}</button>
            <button type="button" onClick={() => setMode(null)} className={`${btn} text-muted`}>{t("cancel")}</button>
          </div>
        </form>
      )}

      {mode === "stop" && (
        <div className="grid gap-3 rounded-[12px] border border-red-200 bg-red-50/60 p-4 text-sm">
          <div className="font-semibold text-red-900">{t("stopTitle", { name: p.name })}</div>
          <ul className="list-disc space-y-1 ps-5 text-red-900/90">
            <li>{t("stop1")}</li>
            <li>{t("stop2")}</li>
            <li>{t("stop3")}</li>
          </ul>
          <div className="flex gap-2">
            <button disabled={pending} onClick={() => run(() => stopCompanyAction(p.id))} className={`${btn} bg-danger text-white`}>{t("stopNow")}</button>
            <button type="button" onClick={() => setMode(null)} className={`${btn} text-muted`}>{t("cancel")}</button>
          </div>
        </div>
      )}

      {err && <p role="alert" className="mt-2 text-sm text-danger">{err}</p>}
    </section>
  );
}
