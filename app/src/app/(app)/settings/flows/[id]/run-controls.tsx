"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { cancelAllAction, cancelRunAction, restoreVersionAction, retryRunAction, runNowAction } from "../actions";

const btn = "h-10 shrink-0 rounded-[10px] border border-line bg-surface px-4 text-sm font-semibold disabled:opacity-50";
type R = { ok: true } | { ok: false; error: string };

function Act({ label, act, onDone, className = btn, okText }: { label: string; act: () => Promise<R>; onDone?: () => void; className?: string; okText?: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="flex flex-wrap items-center gap-2">
      <button type="button" disabled={pending} className={className} onClick={() => start(async () => {
        const r = await act();
        setMsg(r.ok ? (okText ?? null) : r.error);
        if (r.ok) onDone?.();
        router.refresh();
      })}>{label}</button>
      {msg && <span role="status" className="text-sm text-muted">{msg}</span>}
    </span>
  );
}

export function RunNow({ id, ready }: { id: string; ready: boolean }) {
  const t = useTranslations("flows");
  const [phone, setPhone] = useState("");
  return (
    <section className="flex flex-col gap-2 rounded-[14px] border border-line bg-surface p-4">
      <label htmlFor="run-phone" className="font-semibold">{t("runNow")}</label>
      {ready ? (
        <div className="flex flex-wrap gap-2">
          <input id="run-phone" type="tel" dir="ltr" inputMode="tel" value={phone} placeholder="+9715…" onChange={(e) => setPhone(e.target.value)} className="h-10 min-w-0 flex-1 rounded-[10px] border border-line px-3" />
          <Act label={t("start")} okText={t("started")} act={() => runNowAction(id, phone)} onDone={() => setPhone("")} />
        </div>
      ) : (
        <p className="text-sm text-muted">{t("needsPublish")}</p>
      )}
    </section>
  );
}
export function CancelAll({ id, n }: { id: string; n: number }) {
  const t = useTranslations("flows");
  return <Act label={t("cancelAll", { n })} act={() => cancelAllAction(id)} />;
}
export function RestoreButton({ id, version }: { id: string; version: number }) {
  const t = useTranslations("flows");
  return <Act label={t("restore")} okText={t("restored")} act={() => restoreVersionAction(id, version)} />;
}
export function RunButtons({ id, going, failed }: { id: string; going: boolean; failed: boolean }) {
  const t = useTranslations("flows");
  return (
    <>
      {going && <Act label={t("cancel")} act={() => cancelRunAction(id)} />}
      {failed && <Act label={t("retry")} act={() => retryRunAction(id)} className="h-10 rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink disabled:opacity-50" />}
    </>
  );
}
