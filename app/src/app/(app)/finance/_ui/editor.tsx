"use client";
import { SetupNotice } from "./setup-notice";
import type { SetupGap } from "@/lib/finance/readiness";
import { DateInput } from "@/components/date-input";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { calcTotals, formatMoney } from "@/lib/finance/money";
import { findCustomersAction, saveDocAction } from "../actions";

type Line = { key: number; description: string; qty: string; unitPrice: string; discountPct: string; taxRate: string; itemId: string | null };
type Item = { id: string; name: string; description: string | null; price: string; taxRate: string; unit: string | null };
type Customer = { id: string; name: string | null; phone: string };
export type EditorInit = {
  id?: string;
  kind: "quote" | "invoice";
  customer: Customer | null;
  workItemId: string | null;
  cardTitle?: string | null;
  lines: Omit<Line, "key">[];
  issueDate: string;
  dueDate: string;
  validUntil: string;
  notes: string;
  terms: string;
  buyerTrn: string;
  buyerAddress: string;
};

const field = "h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand";
let seq = 1;
const blank = (rate: string): Line => ({ key: seq++, description: "", qty: "1", unitPrice: "", discountPct: "0", taxRate: rate, itemId: null });

/** Quote and invoice editor: customer, lines from the catalog or typed, live totals. Totals are recomputed on the server. */
export function DocEditor({ init, items, taxed, defaultRate, currency, gaps, admin }: { gaps: SetupGap[]; admin: boolean; init: EditorInit; items: Item[]; taxed: boolean; defaultRate: number; currency: string }) {
  const t = useTranslations("finance");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [customer, setCustomer] = useState<Customer | null>(init.customer);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<{ q: string; rows: Customer[] } | null>(null);
  const [lines, setLines] = useState<Line[]>(init.lines.length ? init.lines.map((l) => ({ ...l, key: seq++ })) : [blank(String(defaultRate))]);
  const [v, setV] = useState({ issueDate: init.issueDate, dueDate: init.dueDate, validUntil: init.validUntil, notes: init.notes, terms: init.terms, buyerTrn: init.buyerTrn, buyerAddress: init.buyerAddress });
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const h = setTimeout(() => findCustomersAction(term).then((rows) => setFound({ q: term, rows })).catch(() => undefined), 250);
    return () => clearTimeout(h);
  }, [q]);
  const results = found && found.q === q.trim() ? found.rows : [];

  const totals = useMemo(() => {
    try {
      const ok = lines.filter((l) => l.unitPrice !== "" && Number(l.qty) > 0);
      return ok.length ? calcTotals(ok, currency, taxed) : null;
    } catch {
      return null;
    }
  }, [lines, currency, taxed]);
  const lineAmount = (l: Line) => {
    try {
      if (l.unitPrice === "" || !(Number(l.qty) > 0)) return null;
      const r = calcTotals([l], currency, taxed);
      return r.net + r.tax;
    } catch {
      return null;
    }
  };
  const money = (n: number) => formatMoney(n, currency, locale === "ar" ? "ar" : "en");
  const set = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const pick = (key: number, id: string) => {
    const it = items.find((i) => i.id === id);
    if (it) set(key, { itemId: it.id, description: it.description ? `${it.name} — ${it.description}` : it.name, unitPrice: String(Number(it.price)), taxRate: String(Number(it.taxRate)) });
  };

  const save = (issue: boolean) => {
    setError(null);
    if (!customer) return setError(t("ed_customerSearch"));
    start(async () => {
      const r = await saveDocAction(
        {
          id: init.id,
          kind: init.kind,
          contactId: customer.id,
          workItemId: init.workItemId,
          lines: lines.filter((l) => l.description.trim() || l.unitPrice !== "").map((l) => ({ description: l.description, qty: l.qty, unitPrice: l.unitPrice || "0", discountPct: l.discountPct || "0", taxRate: l.taxRate || "0", itemId: l.itemId })),
          issueDate: v.issueDate || null,
          dueDate: v.dueDate || null,
          validUntil: v.validUntil || null,
          notes: v.notes,
          terms: v.terms,
          buyerTrn: v.buyerTrn,
          buyerAddress: v.buyerAddress,
        },
        issue,
      );
      if (!r.ok) {
        setConfirm(false);
        return setError(r.error);
      }
      router.push(`/finance/docs/${r.data!.id}`);
    });
  };

  const title = init.id ? t("ed_edit") : t(init.kind === "quote" ? "ed_newQuote" : "ed_newInvoice");
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">{title}</h2>
      <section className="grid gap-4 rounded-[14px] border border-line bg-surface p-4 md:grid-cols-2">
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <span className="text-sm font-medium">{t("ed_customer")}</span>
          {customer ? (
            <div className="flex items-center gap-3 rounded-[10px] bg-background px-3 py-2">
              <span className="font-medium">{customer.name || "—"}</span>
              <span dir="ltr" className="text-sm text-muted">{customer.phone}</span>
              <span className="flex-1" />
              <button type="button" onClick={() => setCustomer(null)} className="text-sm text-brand underline">{t("ed_change")}</button>
            </div>
          ) : (
            <div className="relative">
              <label htmlFor="cust" className="sr-only">{t("ed_customerSearch")}</label>
              <input id="cust" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ed_customerSearch")} className={field} autoComplete="off" />
              {q.trim().length >= 2 && found?.q === q.trim() && (
                <ul className="absolute inset-x-0 top-11 z-10 max-h-64 overflow-auto rounded-[10px] border border-line bg-surface shadow-lg">
                  {results.length === 0 && <li className="px-3 py-2 text-sm text-muted">{t("ed_noCustomer")}</li>}
                  {results.map((c) => (
                    <li key={c.id}>
                      <button type="button" onClick={() => (setCustomer(c), setQ(""))} className="flex w-full gap-3 px-3 py-2 text-start text-sm hover:bg-background">
                        <span className="font-medium">{c.name || "—"}</span>
                        <span dir="ltr" className="text-muted">{c.phone}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        {taxed && (
          <>
            <label className="flex flex-col gap-1.5 text-sm">
              {t("ed_buyerTrn")}
              <input value={v.buyerTrn} onChange={(e) => setV({ ...v, buyerTrn: e.target.value })} dir="ltr" className={field} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              {t("ed_buyerAddress")}
              <input value={v.buyerAddress} onChange={(e) => setV({ ...v, buyerAddress: e.target.value })} className={field} />
            </label>
          </>
        )}
        {init.cardTitle && <p className="text-sm text-muted md:col-span-2">{t("ed_card")}: <span className="text-ink">{init.cardTitle}</span></p>}
      </section>

      <section className="rounded-[14px] border border-line bg-surface p-4">
        <h3 className="mb-3 font-semibold">{t("ed_lines")}</h3>
        {!taxed && <p className="mb-3 text-xs text-subtle">{t("ed_noVat")}</p>}
        <div className="hidden grid-cols-[1fr_80px_120px_80px_80px_120px_32px] gap-2 px-1 pb-1 text-xs text-muted md:grid">
          <span>{t("ed_desc")}</span>
          <span>{t("ed_qty")}</span>
          <span>{t("ed_price")}</span>
          <span>{t("ed_disc")}</span>
          <span>{taxed ? t("ed_tax") : ""}</span>
          <span className="text-end">{t(taxed ? "ed_lineTotalVat" : "ed_lineTotal")}</span>
          <span />
        </div>
        <ul className="flex flex-col gap-3 md:gap-2">
          {lines.map((l, i) => {
            const amt = lineAmount(l);
            return (
              <li key={l.key} className="grid grid-cols-2 gap-2 rounded-[10px] border border-line-soft p-2 md:grid-cols-[1fr_80px_120px_80px_80px_120px_32px] md:items-center md:border-0 md:p-0">
                <div className="col-span-2 flex gap-1.5 md:col-span-1">
                  <input aria-label={`${t("ed_desc")} ${i + 1}`} value={l.description} onChange={(e) => set(l.key, { description: e.target.value, itemId: null })} className={field} placeholder={t("ed_desc")} />
                  {items.length > 0 && (
                    <select aria-label={t("ed_fromCatalog")} value="" onChange={(e) => pick(l.key, e.target.value)} className="h-10 w-10 shrink-0 cursor-pointer rounded-[10px] border border-line bg-surface text-center text-sm" title={t("ed_fromCatalog")}>
                      <option value="">☰</option>
                      {items.map((it) => (
                        <option key={it.id} value={it.id}>{it.name} — {Number(it.price)}</option>
                      ))}
                    </select>
                  )}
                </div>
                <label className="flex flex-col gap-0.5 text-[11px] text-muted"><span className="md:sr-only">{t("ed_qty")}</span><input aria-label={t("ed_qty")} inputMode="decimal" dir="ltr" value={l.qty} onChange={(e) => set(l.key, { qty: e.target.value })} className={field} /></label>
                <label className="flex flex-col gap-0.5 text-[11px] text-muted"><span className="md:sr-only">{t("ed_price")}</span><input aria-label={t("ed_price")} inputMode="decimal" dir="ltr" value={l.unitPrice} onChange={(e) => set(l.key, { unitPrice: e.target.value })} className={field} placeholder="0" /></label>
                <label className="flex flex-col gap-0.5 text-[11px] text-muted"><span className="md:sr-only">{t("ed_disc")}</span><input aria-label={t("ed_disc")} inputMode="decimal" dir="ltr" value={l.discountPct} onChange={(e) => set(l.key, { discountPct: e.target.value })} className={field} /></label>
                {taxed ? <label className="flex flex-col gap-0.5 text-[11px] text-muted"><span className="md:sr-only">{t("ed_tax")}</span><input aria-label={t("ed_tax")} inputMode="decimal" dir="ltr" value={l.taxRate} onChange={(e) => set(l.key, { taxRate: e.target.value })} className={field} /></label> : <span className="hidden md:block" />}
                <span dir="ltr" className="self-center text-end text-sm tabular-nums">{amt === null ? "—" : money(amt)}</span>
                <button type="button" aria-label={t("ed_remove")} disabled={lines.length === 1} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="h-8 w-8 self-center rounded-lg text-lg text-muted hover:bg-red-50 hover:text-red-700 disabled:opacity-30">×</button>
              </li>
            );
          })}
        </ul>
        <button type="button" onClick={() => setLines((ls) => [...ls, blank(String(defaultRate))])} className="mt-3 rounded-lg border border-dashed border-line px-3 py-1.5 text-sm text-brand">+ {t("ed_addLine")}</button>
        <dl className="ms-auto mt-4 grid max-w-sm grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
          <dt className="text-muted">{t("subtotal")}</dt>
          <dd dir="ltr" className="text-end tabular-nums">{totals ? money(totals.subtotal) : "—"}</dd>
          {!!totals?.discount && (
            <>
              <dt className="text-muted">{t("discount")}</dt>
              <dd dir="ltr" className="text-end tabular-nums">-{money(totals.discount)}</dd>
            </>
          )}
          {taxed && (
            <>
              <dt className="text-muted">{t("vat")}</dt>
              <dd dir="ltr" className="text-end tabular-nums">{totals ? money(totals.tax) : "—"}</dd>
            </>
          )}
          <dt className="border-t border-line pt-1.5 font-semibold">{t("total")}</dt>
          <dd dir="ltr" className="border-t border-line pt-1.5 text-end text-base font-bold tabular-nums">{totals ? money(totals.total) : "—"}</dd>
        </dl>
      </section>

      <section className="grid gap-4 rounded-[14px] border border-line bg-surface p-4 md:grid-cols-3">
        <label className="flex flex-col gap-1.5 text-sm">
          {t("ed_issueDate")}
          <DateInput value={v.issueDate} onChange={(x) => setV({ ...v, issueDate: x })} className={field} />
        </label>
        {init.kind === "invoice" ? (
          <label className="flex flex-col gap-1.5 text-sm">
            {t("ed_dueDate")}
            <DateInput value={v.dueDate} onChange={(x) => setV({ ...v, dueDate: x })} className={field} />
          </label>
        ) : (
          <label className="flex flex-col gap-1.5 text-sm">
            {t("ed_validUntil")}
            <DateInput value={v.validUntil} onChange={(x) => setV({ ...v, validUntil: x })} className={field} />
          </label>
        )}
        <p className="self-end pb-2 text-xs text-subtle">{t("ed_dateHint")}</p>
        <label className="flex flex-col gap-1.5 text-sm md:col-span-3">
          {t("ed_notes")}
          <textarea rows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} className="rounded-[10px] border border-line bg-surface px-3 py-2 outline-none focus:border-brand" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm md:col-span-3">
          {t("ed_terms")}
          <textarea rows={3} value={v.terms} onChange={(e) => setV({ ...v, terms: e.target.value })} className="rounded-[10px] border border-line bg-surface px-3 py-2 outline-none focus:border-brand" />
        </label>
      </section>

      <SetupNotice gaps={gaps} admin={admin} back={init.id ? `/finance/docs/${init.id}/edit` : undefined} />
      {gaps.length > 0 && <p className="text-sm text-muted">{t("setup.draftFirst")}</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {confirm ? (
        <div className="flex flex-wrap items-center gap-3 rounded-[14px] border border-amber-300 bg-amber-50 p-4">
          <p className="flex-1 text-sm text-amber-900">{t("ed_issueWarn")}</p>
          <button type="button" onClick={() => setConfirm(false)} className="h-10 rounded-[10px] border border-line bg-surface px-4 text-sm">{t("act_cancel")}</button>
          <button type="button" disabled={pending} onClick={() => save(true)} className="h-10 rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink disabled:opacity-60">{t("act_confirm")}</button>
        </div>
      ) : (
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={pending} onClick={() => save(false)} className="h-10 rounded-[10px] border border-line bg-surface px-4 text-sm font-semibold hover:bg-background disabled:opacity-60">{t("ed_saveDraft")}</button>
          <button type="button" disabled={pending || !customer || !totals || gaps.length > 0} title={gaps.length ? t("setup.blocked") : undefined} onClick={() => setConfirm(true)} className="h-10 rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink disabled:opacity-60">{t("ed_saveIssue")}</button>
        </div>
      )}
    </div>
  );
}

