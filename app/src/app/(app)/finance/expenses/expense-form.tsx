"use client";
import { DateInput } from "@/components/date-input";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { expenseAction, voidExpenseAction } from "../actions";

const field = "h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand";
type Acc = { id: string; name: string };

/** Record an expense: category, where it was paid from, amount and input VAT, supplier, receipt file. */
export function ExpenseForm({ categories, paidFrom, taxed, today, suppliers, invoices, invoiceId }: { categories: Acc[]; paidFrom: Acc[]; taxed: boolean; today: string; suppliers: string[]; invoices: Acc[]; invoiceId?: string }) {
  const t = useTranslations("finance");
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form
      id="new"
      ref={ref}
      className="grid gap-3 rounded-[14px] border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4"
      action={(f) =>
        start(async () => {
          const r = await expenseAction(f);
          setMsg(r.ok ? { ok: true, text: t("set_saved") } : { ok: false, text: r.error });
          if (r.ok) {
            ref.current?.reset();
            router.refresh();
          }
        })
      }
    >
      <h2 className="font-semibold sm:col-span-2 lg:col-span-4">{t("ex_add")}</h2>
      <label className="flex flex-col gap-1 text-sm sm:col-span-2">
        {t("ex_job")}
        <select name="docId" defaultValue={invoiceId ?? ""} className={field}>
          <option value="">{t("ex_noJob")}</option>
          {invoices.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("pay_date")}
        <DateInput name="date" defaultValue={today} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("ex_category")}
        <select name="accountId" required className={field}>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("ex_net")}
        <input name="net" required inputMode="decimal" dir="ltr" className={field} />
      </label>
      {taxed ? (
        <label className="flex flex-col gap-1 text-sm" title={t("ex_taxHint")}>
          {t("ex_tax")}
          <input name="tax" inputMode="decimal" dir="ltr" placeholder="0" className={field} />
        </label>
      ) : (
        <span className="hidden lg:block" />
      )}
      <label className="flex flex-col gap-1 text-sm">
        {t("ex_from")}
        <select name="paidFromAccountId" required className={field}>
          {paidFrom.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("ex_supplier")}
        <input name="supplierName" list="suppliers" className={field} />
        <datalist id="suppliers">{suppliers.map((s) => <option key={s} value={s} />)}</datalist>
      </label>
      {taxed && (
        <label className="flex flex-col gap-1 text-sm">
          {t("ex_supplierTrn")}
          <input name="supplierTrn" dir="ltr" className={field} />
        </label>
      )}
      <label className="flex flex-col gap-1 text-sm">
        {t("ex_ref")}
        <input name="reference" className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm sm:col-span-2">
        {t("ex_note")}
        <input name="note" className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm sm:col-span-2">
        {t("ex_file")}
        <input type="file" name="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="text-sm file:me-3 file:rounded-lg file:border file:border-line file:bg-background file:px-3 file:py-1.5" />
      </label>
      {taxed && <p className="text-xs text-subtle sm:col-span-2 lg:col-span-4">{t("ex_taxHint")}</p>}
      <div className="flex items-center justify-end gap-3 sm:col-span-2 lg:col-span-4">
        {msg && <p role="status" className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p>}
        <button disabled={pending} className="h-10 rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink disabled:opacity-60">{t("ex_save")}</button>
      </div>
    </form>
  );
}

export function VoidExpense({ id }: { id: string }) {
  const t = useTranslations("finance");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="relative z-10 text-xs text-red-700 underline">{t("ex_void")}</button>;
  return (
    <span className="relative z-10 flex flex-wrap items-center gap-1.5">
      <input aria-label={t("act_reason")} placeholder={t("act_reason")} value={reason} onChange={(e) => setReason(e.target.value)} className="h-8 w-32 rounded-lg border border-line px-2 text-xs" />
      <button type="button" disabled={pending} onClick={() => start(async () => { const r = await voidExpenseAction(id, reason); if (!r.ok) return setErr(r.error); router.refresh(); })} className="h-8 rounded-lg bg-red-700 px-2 text-xs text-white">{t("act_confirm")}</button>
      <button type="button" onClick={() => setOpen(false)} className="text-xs text-muted">{t("act_cancel")}</button>
      {err && <span className="text-xs text-red-700">{err}</span>}
    </span>
  );
}
