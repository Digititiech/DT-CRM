"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { linkExpenseAction } from "../../actions";

type Tied = { id: string; label: string; amount: string };
type Free = { id: string; label: string };

/**
 * The job's profit on its invoice: revenue before VAT, the costs tied to it, profit and margin;
 * tie an existing expense, add a new one for this invoice, or untie one.
 */
export function JobProfit({ docId, revenue, costs, profit, margin, tied, free, canEdit }: { docId: string; revenue: string; costs: string; profit: string; margin: number | null; tied: Tied[]; free: Free[]; canEdit: boolean }) {
  const t = useTranslations("finance");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [pick, setPick] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const run = (id: string, to: string | null) =>
    start(async () => {
      setErr(null);
      const r = await linkExpenseAction(id, to);
      if (!r.ok) return setErr(r.error);
      setPick("");
      router.refresh();
    });
  const loss = profit.trim().startsWith("-");
  return (
    <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-4 text-sm">
      <h2 className="font-semibold">{t("jp_title")}</h2>
      <dl className="grid grid-cols-2 gap-y-1.5">
        <dt className="text-gray-500">{t("jp_revenue")}</dt>
        <dd dir="ltr" className="text-end tabular-nums">{revenue}</dd>
        <dt className="text-gray-500">{t("jp_costs")}</dt>
        <dd dir="ltr" className="text-end tabular-nums">{costs}</dd>
        <dt className="border-t border-line pt-1.5 font-semibold">{t("jp_profit")}</dt>
        <dd dir="ltr" className={`border-t border-line pt-1.5 text-end font-bold tabular-nums ${loss ? "text-red-700" : "text-emerald-700"}`}>{profit}</dd>
        {margin !== null && (
          <>
            <dt className="text-gray-500">{t("jp_margin")}</dt>
            <dd dir="ltr" className="text-end tabular-nums">{margin}%</dd>
          </>
        )}
      </dl>
      {tied.length > 0 && (
        <ul className="flex flex-col gap-1.5 border-t border-line-soft pt-2">
          {tied.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="min-w-0 flex-1 truncate">{e.label}</span>
              <span dir="ltr" className="tabular-nums">{e.amount}</span>
              {canEdit && <button type="button" disabled={pending} onClick={() => run(e.id, null)} className="text-red-700 underline">{t("jp_untie")}</button>}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className="flex flex-col gap-2 border-t border-line-soft pt-2">
          {free.length > 0 && (
            <div className="flex gap-2">
              <select aria-label={t("jp_tie")} value={pick} onChange={(e) => setPick(e.target.value)} className="h-9 min-w-0 flex-1 rounded-[10px] border border-line bg-surface px-2 text-xs">
                <option value="">{t("jp_pick")}</option>
                {free.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
              <button type="button" disabled={!pick || pending} onClick={() => run(pick, docId)} className="h-9 rounded-[10px] border border-line px-3 text-xs disabled:opacity-60">{t("jp_tie")}</button>
            </div>
          )}
          <Link href={`/finance/expenses?invoice=${docId}#new`} className="text-xs text-brand underline">{t("jp_new")}</Link>
        </div>
      )}
      {err && <p role="alert" className="text-xs text-red-700">{err}</p>}
      <p className="text-[11px] text-subtle">{t("jp_note")}</p>
    </section>
  );
}
