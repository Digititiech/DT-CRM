"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import type { DriveStatus } from "@/lib/google/drive";
import type { backupStatus } from "@/lib/backup/service";
import { btnCls, inputCls } from "@/components/ui-classes";
import { backupNowAction, disconnectDriveAction, recoveryKeyAction, saveBackupAction, saveDriveClientAction } from "./actions";

type Backup = Awaited<ReturnType<typeof backupStatus>>;
const quiet = "h-10 rounded-[10px] border border-line px-4 text-sm font-semibold disabled:opacity-50";
const RESULTS = ["connected", "refused", "expired", "permission", "failed", "client"];

/** Platform → Settings → «الربط»: connect the operator's Google Drive, and the backups kept in it. */
export function DrivePanel({ drive, backup, redirectUri, result }: { drive: DriveStatus; backup: Backup; redirectUri: string; result?: string }) {
  const t = useTranslations("platform.drive");
  const fmt = useFormatter();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [key, setKey] = useState("");
  const [keySaved, setKeySaved] = useState(backup.on);
  const haveKeys = !!drive.clientId && drive.hasSecret;

  useEffect(() => {
    if (!backup.running) return;
    const id = setInterval(() => router.refresh(), 10_000);
    return () => clearInterval(id);
  }, [backup.running, router]);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn().catch(() => ({ ok: false, error: "other" }));
      setError(r.ok ? "" : t(["clientId", "secret", "keep"].includes(r.error ?? "") ? (`x_${r.error}` as "x_other") : r.error === "not_connected" ? "e_not_connected" : "x_other"));
      if (r.ok) router.refresh();
    });
  const code = (backup.error ?? "").split(":")[0];

  return (
    <div className="mt-4 space-y-5">
      <section className="space-y-4 rounded-[12px] border border-line p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="font-bold">Google Drive</h3>
            <p className="text-sm text-muted">{t("help")}</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${drive.broken ? "bg-red-50 text-red-800" : drive.connected ? "bg-green-50 text-green-800" : "bg-line-soft text-gray-700"}`}>
            {t(drive.broken ? "brokenBadge" : drive.connected ? "connected" : "off")}
          </span>
        </div>
        {result && RESULTS.includes(result) && (
          <p role="status" className={`rounded-[10px] px-3 py-2 text-sm ${result === "connected" ? "bg-green-50 text-green-900" : "bg-amber-50 text-amber-900"}`}>{t(`r_${result}` as "r_connected")}</p>
        )}
        {drive.connected && drive.email && <p className="text-sm"><bdi dir="ltr">{drive.email}</bdi></p>}
        <div className="flex flex-wrap gap-2">
          {haveKeys && (!drive.connected || drive.broken) && (
            // A full page load: the route redirects to Google.
            // eslint-disable-next-line @next/next/no-html-link-for-pages
            <a href="/api/platform/google/connect" className={`${btnCls} inline-flex items-center`}>{t(drive.broken ? "reconnect" : "connect")}</a>
          )}
          {drive.connected && <button type="button" disabled={busy} onClick={() => confirm(t("disconnectSure")) && run(disconnectDriveAction)} className={quiet}>{t("disconnect")}</button>}
        </div>
        <details open={!haveKeys} className="rounded-[10px] bg-background px-3 py-2">
          <summary className="cursor-pointer text-sm font-semibold">{t(haveKeys ? "keysEdit" : "keys")}</summary>
          <div className="space-y-4 py-3">
            <div>
              <h4 className="mb-1.5 text-sm font-semibold">{t("stepsTitle")}</h4>
              <ol className="list-decimal space-y-1.5 ps-5 text-sm text-gray-700">
                <li>{t("s1")} <a href="https://console.cloud.google.com/" target="_blank" rel="noreferrer" className="text-brand underline">{t("open")}</a></li>
                <li>{t("s2")}</li>
                <li>{t("s3")}</li>
                <li>
                  {t("s4")}
                  <span className="mt-1.5 flex flex-wrap items-center gap-2">
                    <code dir="ltr" className="break-all rounded bg-surface px-2 py-1 text-xs">{redirectUri}</code>
                    <button type="button" onClick={() => void navigator.clipboard.writeText(redirectUri).then(() => setCopied(true))} className="rounded-lg border border-line px-2.5 py-1 text-xs">{t(copied ? "copied" : "copy")}</button>
                  </span>
                </li>
                <li>{t("s5")}</li>
              </ol>
            </div>
            <form action={(f) => run(() => saveDriveClientAction(String(f.get("clientId")), String(f.get("secret"))))} className="grid max-w-xl gap-3">
              <label className="grid gap-1 text-sm">Client ID<input name="clientId" required dir="ltr" autoComplete="off" defaultValue={drive.clientId} className={inputCls} /></label>
              <label className="grid gap-1 text-sm">Client Secret<input name="secret" type="password" dir="ltr" autoComplete="new-password" className={inputCls} />{drive.hasSecret && <span className="text-xs text-subtle">{t("secretKept")}</span>}</label>
              <button disabled={busy} className={`${btnCls} justify-self-start`}>{t("keysSave")}</button>
            </form>
          </div>
        </details>
      </section>

      <section className="space-y-4 rounded-[12px] border border-line p-4">
        <div>
          <h3 className="font-bold">{t("b_title")}</h3>
          <p className="text-sm text-muted">{t("b_help")}</p>
        </div>
        {!drive.connected ? (
          <p className="text-sm text-gray-700">{t("b_needDrive")}</p>
        ) : (
          <>
            {backup.on && backup.error && <p role="alert" className="rounded-[10px] bg-red-50 px-3 py-2 text-sm text-red-800">{t(["reconnect", "not_connected", "full", "late"].includes(code) ? (`e_${code}` as "e_google") : "e_google")}</p>}
            {backup.on && (
              <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
                <div><dt className="text-xs text-muted">{t("b_last")}</dt><dd className="font-semibold">{backup.lastAt ? fmt.dateTime(new Date(backup.lastAt), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dubai" }) : t("b_none")}</dd></div>
                {backup.lastBytes !== null && <div><dt className="text-xs text-muted">{t("b_size")}</dt><dd className="font-semibold" dir="ltr">{fmt.number(backup.lastBytes / 1048576, { maximumFractionDigits: 1 })} MB</dd></div>}
                {backup.lastAt && <div><dt className="text-xs text-muted">{t("b_sets")}</dt><dd className="font-semibold">{fmt.number(backup.sets)}</dd></div>}
              </dl>
            )}
            <div className="space-y-2 rounded-[10px] bg-amber-50 p-3">
              <h4 className="text-sm font-semibold text-amber-900">{t("k_title")}</h4>
              <p className="text-sm text-amber-900">{t("k_help")}</p>
              {key ? (
                <code dir="ltr" className="block select-all break-all rounded bg-surface px-3 py-2 font-mono text-sm">{key}</code>
              ) : (
                <button type="button" disabled={busy} className={`${quiet} bg-surface`} onClick={() => start(async () => { const r = await recoveryKeyAction(); if (r.ok) setKey(r.key); else setError(t("x_other")); })}>{t("k_show")}</button>
              )}
              {!backup.on && key && (
                <label className="flex items-center gap-2 text-sm text-amber-900"><input type="checkbox" checked={keySaved} onChange={(e) => setKeySaved(e.target.checked)} />{t("k_saved")}</label>
              )}
            </div>
            <form action={(f) => run(() => saveBackupAction(f.get("on") === "on", Number(f.get("keep"))))} className="flex flex-wrap items-end gap-4">
              <label className="flex h-10 items-center gap-2 text-sm font-semibold"><input type="checkbox" name="on" defaultChecked={backup.on} disabled={!keySaved} />{t("b_on")}</label>
              <label className="grid gap-1 text-sm">{t("b_keep")}<input type="number" name="keep" min={2} max={60} defaultValue={backup.keep} className={`${inputCls} !w-24`} /></label>
              <button disabled={busy || !keySaved} className={btnCls}>{t("b_save")}</button>
              {backup.on && <button type="button" disabled={busy || backup.running} onClick={() => run(backupNowAction)} className={quiet}>{t("b_now")}</button>}
            </form>
            {!keySaved && <p className="text-xs text-muted">{t("k_need")}</p>}
            {backup.running && <p role="status" className="text-sm text-gray-700">{t("b_running")}</p>}
          </>
        )}
      </section>
      {error && <p role="alert" className="rounded-[10px] bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
    </div>
  );
}
