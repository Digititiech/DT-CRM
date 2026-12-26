"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { respondAction } from "./actions";

export function PrintButton() {
  const t = useTranslations("finance");
  return <button type="button" onClick={() => window.print()} className="h-10 rounded-[10px] border border-gray-300 bg-white px-4 text-sm">{t("pub_print")}</button>;
}

/** Accept or decline a quote. */
export function Respond({ token, defaultName }: { token: string; defaultName: string }) {
  const t = useTranslations("finance");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<null | "accept" | "reject">(null);
  const [name, setName] = useState(defaultName);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const go = (accept: boolean) =>
    start(async () => {
      const r = await respondAction(token, accept, name, reason);
      if (!r.ok) return setErr(r.error === "expired" ? t("pub_expired") : r.error);
      router.refresh();
    });
  const field = "h-11 w-full rounded-[10px] border border-gray-300 px-3 outline-none focus:border-teal-600";
  return (
    <div className="flex flex-col gap-3 rounded-[14px] border border-gray-200 bg-white p-4 print:hidden">
      {!mode && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setMode("accept")} className="h-11 flex-1 rounded-[10px] bg-teal-700 px-5 font-semibold text-white">{t("pub_accept")}</button>
          <button type="button" onClick={() => setMode("reject")} className="h-11 rounded-[10px] border border-gray-300 px-5">{t("pub_reject")}</button>
        </div>
      )}
      {mode === "accept" && (
        <>
          <label className="flex flex-col gap-1 text-sm">
            {t("pub_name")}
            <input value={name} onChange={(e) => setName(e.target.value)} className={field} />
          </label>
          <div className="flex gap-2">
            <button type="button" disabled={pending || !name.trim()} onClick={() => go(true)} className="h-11 flex-1 rounded-[10px] bg-teal-700 font-semibold text-white disabled:opacity-60">{t("pub_accept")}</button>
            <button type="button" onClick={() => setMode(null)} className="h-11 rounded-[10px] border border-gray-300 px-4">{t("act_cancel")}</button>
          </div>
        </>
      )}
      {mode === "reject" && (
        <>
          <label className="flex flex-col gap-1 text-sm">
            {t("pub_reason")}
            <input value={reason} onChange={(e) => setReason(e.target.value)} className={field} />
          </label>
          <div className="flex gap-2">
            <button type="button" disabled={pending} onClick={() => go(false)} className="h-11 flex-1 rounded-[10px] bg-gray-800 font-semibold text-white disabled:opacity-60">{t("pub_reject")}</button>
            <button type="button" onClick={() => setMode(null)} className="h-11 rounded-[10px] border border-gray-300 px-4">{t("act_cancel")}</button>
          </div>
        </>
      )}
      {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
    </div>
  );
}
