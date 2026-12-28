"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { inputCls } from "@/components/ui-classes";
import { createDemoAction, customizeDemoAction, demoLinkAction, enterCompanyAction, resetDemoAction } from "../actions";

type Names = { company: string; manager: string; staff: string[] };

/** The demo account: create, enter, reset, and an optional visitor link for prospects. */
export function DemoCard(p: { id: string | null; isAdmin: boolean; canEnter: boolean; linkOn: boolean; link: string | null; resetAt: string | null; counts: { contacts: number; chats: number; cards: number } | null; names: Names; daily: boolean }) {
  const t = useTranslations("platform.demo");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [f, setF] = useState({ ...p.names, daily: p.daily });
  const [saved, setSaved] = useState(false);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setErr(null);
      const r = await fn();
      if (r.ok) router.refresh();
      else setErr(r.error ?? "error");
    });
  const btn = "h-10 rounded-[10px] px-4 text-sm font-semibold disabled:opacity-50";
  return (
    <section className="rounded-[14px] border border-violet-200 bg-violet-50/60 p-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-[1_1_18rem]">
          <h2 className="font-bold">{t("title")}</h2>
          <p className="text-sm text-muted">{t("help")}</p>
          {p.counts && <p className="mt-1 text-xs text-violet-900">{t("counts", p.counts)}{p.resetAt ? ` · ${t("resetAt", { date: new Date(p.resetAt).toLocaleString("ar-AE", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dubai" }) })}` : ""}</p>}
        </div>
        {!p.id ? (
          <button disabled={pending} onClick={() => run(createDemoAction)} className={`${btn} bg-violet-700 text-white`}>{pending ? t("working") : t("create")}</button>
        ) : (
          <div className="flex flex-wrap gap-2">
            {p.canEnter && (
              <form action={enterCompanyAction.bind(null, p.id)}>
                <button className={`${btn} bg-violet-700 text-white`}>{t("enter")}</button>
              </form>
            )}
            <button disabled={pending} onClick={() => confirm(t("resetConfirm")) && run(resetDemoAction)} className={`${btn} border border-violet-300 bg-white text-violet-900`}>{t("reset")}</button>
          </div>
        )}
      </div>

      {p.id && p.isAdmin && (
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-2 rounded-[12px] border border-violet-200 bg-white p-4 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex-1 font-semibold">{t("linkTitle")}</span>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={p.linkOn} disabled={pending} onChange={(e) => run(() => demoLinkAction(e.target.checked, false))} />
              {p.linkOn ? t("linkOn") : t("linkOff")}
            </label>
          </div>
          <p className="text-xs text-muted">{t("linkHelp")}</p>
          {p.linkOn && p.link && (
            <div className="flex flex-wrap items-center gap-2">
              <code dir="ltr" className="min-w-0 flex-[1_1_12rem] truncate rounded-[8px] bg-gray-100 px-2 py-1.5 text-xs">{p.link}</code>
              <button type="button" onClick={() => { navigator.clipboard?.writeText(p.link!); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="h-8 rounded-[8px] border border-line px-3 text-xs font-semibold">{copied ? t("copied") : t("copy")}</button>
              <button type="button" onClick={() => { if (navigator.share) navigator.share({ title: p.names.company, url: p.link! }).catch(() => null); else window.open(`https://wa.me/?text=${encodeURIComponent(p.link!)}`, "_blank", "noopener"); }} className="h-8 rounded-[8px] bg-violet-700 px-3 text-xs font-semibold text-white">{t("share")}</button>
              <button type="button" disabled={pending} onClick={() => run(() => demoLinkAction(true, true))} className="h-8 rounded-[8px] px-3 text-xs text-muted hover:text-foreground">{t("renew")}</button>
            </div>
          )}
        </div>
      )}
      {p.id && p.isAdmin && (
        <details className="mt-3 rounded-[12px] border border-violet-200 bg-white p-4 text-sm">
          <summary className="cursor-pointer font-semibold">{t("customize")}</summary>
          <form
            className="mt-3 grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              setSaved(false);
              run(async () => { const r = await customizeDemoAction(f); setSaved(r.ok); return r; });
            }}
          >
            <label className="grid gap-1">{t("company")}<input required maxLength={80} value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} className={inputCls} /></label>
            <label className="grid gap-1">{t("manager")}<input required maxLength={80} value={f.manager} onChange={(e) => setF({ ...f, manager: e.target.value })} className={inputCls} /></label>
            <fieldset className="grid gap-2 sm:col-span-2 sm:grid-cols-3">
              <legend className="mb-1">{t("staff")}</legend>
              {f.staff.map((n, i) => <input key={i} required maxLength={80} aria-label={`${t("staff")} ${i + 1}`} value={n} onChange={(e) => setF({ ...f, staff: f.staff.map((x, j) => (j === i ? e.target.value : x)) })} className={inputCls} />)}
            </fieldset>
            <label className="flex items-start gap-2 sm:col-span-2">
              <input type="checkbox" className="mt-1" checked={f.daily} onChange={(e) => setF({ ...f, daily: e.target.checked })} />
              <span>{t("daily")}<span className="block text-xs text-muted">{t("dailyHelp")}</span></span>
            </label>
            <div className="flex items-center gap-3">
              <button disabled={pending} className={`${btn} bg-violet-700 text-white`}>{t("save")}</button>
              {saved && !pending && <span role="status" className="text-green-700">{t("saved")}</span>}
            </div>
          </form>
        </details>
      )}
      {err && <p role="alert" className="mt-2 text-sm text-danger">{err}</p>}
    </section>
  );
}
