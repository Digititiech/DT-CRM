"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { askDiscountAction, decideDiscountAction } from "../../actions";

export type DiscountView = {
  pct: number;
  /** What came off, written as money. */
  amount: string;
  cap: number | null;
  over: boolean;
  approved: boolean;
  canApprove: boolean;
  canWrite: boolean;
  draft: boolean;
  state: "pending" | "approved" | "rejected" | null;
  reason: string | null;
  askedBy: string | null;
  askedAt: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  note: string | null;
};

/** The discount on a document, for the company only: how much, why, and a manager's answer when it is above the cap. */
export function DiscountPanel({ id, d }: { id: string; d: DiscountView }) {
  const t = useTranslations("finance");
  const router = useRouter();
  const [text, setText] = useState(d.state === "pending" ? "" : (d.reason ?? ""));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error);
      router.refresh();
    });
  const field = "h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand";
  const needs = d.draft && d.over && !d.approved;
  const mine = d.draft && d.state === "pending" && d.canApprove && d.canWrite;
  return (
    <section aria-labelledby="dc-h" className={`flex flex-col gap-2 rounded-[14px] border p-4 text-sm print:hidden ${needs || mine ? "border-amber-300 bg-amber-50" : "border-line bg-surface"}`}>
      <h2 id="dc-h" className="font-semibold">{t("dc_title")} <span dir="ltr">{d.pct}%</span> <span className="font-normal text-muted">({d.amount})</span></h2>
      <p className="text-xs text-muted">{t("dc_inside")}</p>
      {d.reason && <p>{t("dc_reasonWas")}: {d.reason}</p>}
      {d.state === "pending" && <p className="font-medium text-amber-950">{t("dc_pending", { who: d.askedBy ?? "", at: d.askedAt ?? "" })}</p>}
      {d.state === "approved" && d.decidedBy && <p className="text-emerald-800">{t("dc_approved", { who: d.decidedBy, at: d.decidedAt ?? "" })}{d.note ? `: ${d.note}` : ""}</p>}
      {d.state === "rejected" && <p className="text-red-800">{t("dc_rejected", { who: d.decidedBy ?? "", at: d.decidedAt ?? "" })}{d.note ? `: ${d.note}` : ""}</p>}
      {mine ? (
        <>
          <label className="flex flex-col gap-1">{t("dc_note")}<input value={text} maxLength={500} onChange={(e) => setText(e.target.value)} className={field} /></label>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending} onClick={() => run(() => decideDiscountAction(id, { ok: true, pct: d.pct, note: text }))} className="h-10 rounded-[10px] bg-brand px-4 font-semibold text-brand-ink disabled:opacity-60">{t("dc_approve")}</button>
            <button type="button" disabled={pending || !text.trim()} title={text.trim() ? undefined : t("dc_noteMust")} onClick={() => run(() => decideDiscountAction(id, { ok: false, pct: d.pct, note: text }))} className="h-10 rounded-[10px] border border-red-300 bg-surface px-4 font-semibold text-red-700 disabled:opacity-60">{t("dc_refuse")}</button>
          </div>
        </>
      ) : (
        needs && d.canWrite && d.state !== "pending" && (
          <>
            <p className="text-amber-950">{t("dc_over", { pct: d.pct, cap: d.cap ?? 0 })}</p>
            <label className="flex flex-col gap-1">{t("dc_reasonMust")}<input value={text} maxLength={500} onChange={(e) => setText(e.target.value)} className={field} /></label>
            <button type="button" disabled={pending || !text.trim()} onClick={() => run(() => askDiscountAction(id, text))} className="h-10 self-start rounded-[10px] bg-brand px-4 font-semibold text-brand-ink disabled:opacity-60">{t("dc_ask")}</button>
          </>
        )
      )}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800">{error}</p>}
    </section>
  );
}
