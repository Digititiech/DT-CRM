"use client";
import { DateInput } from "@/components/date-input";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { createDeliveryAction } from "../../actions";

type L = { lineId: string; description: string; ordered: number; delivered: number };
const field = "h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand";

/** Pick what goes out now (everything left by default); the rest can follow on another note. */
export function DeliveryForm({ invoiceId, today, address, lines }: { invoiceId: string; today: string; address: string; lines: L[] }) {
  const t = useTranslations("finance");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(lines.map((l) => [l.lineId, String(Math.max(0, l.ordered - l.delivered))])));
  const [date, setDate] = useState(today);
  const [addr, setAddr] = useState(address);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const save = () =>
    start(async () => {
      setError(null);
      const r = await createDeliveryAction(invoiceId, { lines: lines.map((l) => ({ lineId: l.lineId, qty: Number(qty[l.lineId] || 0) })), date, notes, address: addr });
      if (!r.ok) return setError(r.error);
      router.push(`/finance/docs/${r.data!.id}`);
    });
  return (
    <div className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-4">
      <table className="stack w-full text-sm">
        <thead className="text-xs text-muted">
          <tr>
            <th className="py-2 text-start font-medium">{t("ed_desc")}</th>
            <th className="py-2 text-end font-medium">{t("dn_ordered")}</th>
            <th className="py-2 text-end font-medium">{t("dn_before")}</th>
            <th className="w-32 py-2 text-end font-medium">{t("dn_now")}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const left = Math.max(0, l.ordered - l.delivered);
            return (
              <tr key={l.lineId} className="border-t border-line-soft">
                <td className="py-2 pe-2">{l.description}</td>
                <td data-label={t("dn_ordered")} dir="ltr" className="py-2 text-end tabular-nums">{l.ordered}</td>
                <td data-label={t("dn_before")} dir="ltr" className="py-2 text-end tabular-nums text-gray-500">{l.delivered}</td>
                <td data-label={t("dn_now")} className="py-2 ps-2">
                  <input
                    aria-label={`${t("dn_now")}: ${l.description}`}
                    inputMode="decimal"
                    dir="ltr"
                    disabled={left <= 0}
                    value={qty[l.lineId]}
                    onChange={(e) => setQty({ ...qty, [l.lineId]: e.target.value })}
                    className={`${field} text-end`}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          {t("dv_deliveryDate")}
          <DateInput value={date} onChange={setDate} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t("dn_address")}
          <input value={addr} onChange={(e) => setAddr(e.target.value)} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm sm:col-span-2">
          {t("dn_notes")}
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="rounded-[10px] border border-line bg-surface px-3 py-2 text-sm outline-none focus:border-brand" />
        </label>
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="flex justify-end">
        <button type="button" disabled={pending} onClick={save} className="h-10 rounded-[10px] bg-brand px-5 text-sm font-semibold text-brand-ink disabled:opacity-60">{t("dn_issue")}</button>
      </div>
    </div>
  );
}
