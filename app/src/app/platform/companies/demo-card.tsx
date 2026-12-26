"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createDemoAction, demoLinkAction, enterCompanyAction, resetDemoAction } from "../actions";

/** The demo account: create, enter, reset, and an optional visitor link for prospects. */
export function DemoCard(p: { id: string | null; isAdmin: boolean; canEnter: boolean; linkOn: boolean; link: string | null; resetAt: string | null; counts: { contacts: number; chats: number; cards: number } | null }) {
  const t = useTranslations("platform.demo");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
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
        <div className="min-w-0 flex-1">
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
        <div className="mt-4 grid gap-2 rounded-[12px] border border-violet-200 bg-white p-4 text-sm">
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
              <code dir="ltr" className="min-w-0 flex-1 truncate rounded-[8px] bg-gray-100 px-2 py-1.5 text-xs">{p.link}</code>
              <button type="button" onClick={() => { navigator.clipboard?.writeText(p.link!); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="h-8 rounded-[8px] border border-line px-3 text-xs font-semibold">{copied ? t("copied") : t("copy")}</button>
              <button type="button" disabled={pending} onClick={() => run(() => demoLinkAction(true, true))} className="h-8 rounded-[8px] px-3 text-xs text-muted hover:text-foreground">{t("renew")}</button>
            </div>
          )}
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-sm text-danger">{err}</p>}
    </section>
  );
}
