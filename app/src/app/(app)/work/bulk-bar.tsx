"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";
import { ConfirmDelete } from "@/components/confirm-delete";
import type { CardBulkAction } from "@/lib/work/bulk";
import { bulkCardsAction } from "./actions";

const boxes = () => [...document.querySelectorAll<HTMLInputElement>("input[data-cardpick]")];
const OTHER = "__other__";

/** Header checkbox in the list view: picks every card shown. */
export function PickAllCards({ label }: { label: string }) {
  return <input type="checkbox" aria-label={label} onChange={(e) => { for (const b of boxes()) b.checked = e.target.checked; document.dispatchEvent(new Event("cardpick-change")); }} />;
}
export function PickCard({ id, label }: { id: string; label: string }) {
  return <input type="checkbox" data-cardpick value={id} aria-label={label} onChange={() => document.dispatchEvent(new Event("cardpick-change"))} />;
}

/**
 * Actions on many cards at once: assign, move to a stage, close (won / lost /
 * abandoned with a reason), reopen, archive, export, delete. With nothing
 * picked it offers the export of every card in the current filters.
 */
export function CardBulkBar({
  exportHref,
  stages,
  people,
  lostReasons,
  abandonedReasons,
  statuses,
  archived,
  can,
  filter,
  total,
}: {
  exportHref: string;
  stages: { key: string; name: string }[];
  people: { id: string; name: string }[];
  lostReasons: string[];
  abandonedReasons: string[];
  statuses: string[];
  archived: boolean;
  can: { write: boolean; assign: boolean; close: boolean; export: boolean; delete: boolean };
  /** The board's filters, for "pick all N" (every matching card, not only those shown). */
  filter: import("@/lib/work/board").BoardQuery;
  total: number;
}) {
  const t = useTranslations("work.bulk");
  const tw = useTranslations("work");
  const router = useRouter();
  const query = useSearchParams().toString();
  const [picked, setPicked] = useState<{ query: string; ids: string[] }>({ query, ids: [] });
  const ids = picked.query === query ? picked.ids : [];
  const [allOf, setAllOf] = useState<string | null>(null);
  const all = allOf === query;
  const pageAll = ids.length > 0 && ids.length === boxes().length;
  const target = all ? { filter } : ids;
  const count = all ? total : ids.length;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [closing, setClosing] = useState<"lost" | "abandoned" | null>(null);
  const [pick, setPick] = useState("");
  const [details, setDetails] = useState("");
  const [pending, start] = useTransition();
  useEffect(() => {
    for (const b of boxes()) b.checked = false;
  }, [query]);
  useEffect(() => {
    const read = () => {
      setPicked({ query: new URLSearchParams(location.search).toString(), ids: boxes().filter((b) => b.checked).map((b) => b.value) });
      setAllOf(null);
    };
    document.addEventListener("cardpick-change", read);
    return () => document.removeEventListener("cardpick-change", read);
  }, []);
  const clear = () => {
    for (const b of boxes()) b.checked = false;
    setPicked({ query, ids: [] });
    setAllOf(null);
  };
  const run = (action: CardBulkAction) =>
    start(async () => {
      const r = await bulkCardsAction(target, action);
      if (r.ok) {
        setMsg({ ok: !r.failed, text: r.failed ? t("doneSome", { n: r.done, f: r.failed, why: r.errors.join("، ") }) : t("done", { n: r.done }) });
        clear();
        setClosing(null);
        router.refresh();
      } else setMsg({ ok: false, text: r.error });
    });
  const sel = "h-9 rounded-[10px] border border-line bg-surface px-2 text-[13px]";
  const reasons = closing === "lost" ? lostReasons : abandonedReasons;
  const reason = [pick === OTHER ? tw("item.otherReason") : pick, details.trim()].filter(Boolean).join(" — ");

  if (!ids.length)
    return (
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        {msg && <span role="status" className={msg.ok ? "text-emerald-700" : "text-danger"}>{msg.text}</span>}
        <span className="text-muted">{t("hint")}</span>
        {can.export && (
          <a href={exportHref} className="flex h-9 items-center gap-1.5 rounded-[10px] border border-line bg-surface px-3 text-gray-700 hover:border-brand hover:text-brand">
            <Icon name="download" size={15} />
            {t("exportAll")}
          </a>
        )}
      </div>
    );

  return (
    <div role="toolbar" aria-label={t("bar")} aria-busy={pending} className="flex flex-wrap items-center gap-2 rounded-[12px] border border-brand/40 bg-brand-soft px-3 py-2 text-[13px]">
      <span className="font-semibold">{t("picked", { n: count })}</span>
      {pageAll && !all && total > ids.length && (
        <button type="button" onClick={() => setAllOf(query)} className="rounded-lg bg-surface px-2.5 py-1 font-semibold text-brand underline">{t("pickAllN", { n: total })}</button>
      )}
      {all && <button type="button" onClick={() => setAllOf(null)} className="text-xs text-muted underline">{t("pickPageOnly", { n: ids.length })}</button>}
      {all && <span className="text-xs text-gray-600">{t("noAutomations")}</span>}
      {can.assign && (
        <select aria-label={t("assign")} value="" disabled={pending} onChange={(e) => e.target.value && run({ kind: "assign", userId: e.target.value === "none" ? null : e.target.value })} className={sel}>
          <option value="">{t("assign")}…</option>
          <option value="none">{t("nobody")}</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
      {can.write && !archived && (
        <select aria-label={t("stage")} value="" disabled={pending} onChange={(e) => e.target.value && run({ kind: "stage", stage: e.target.value })} className={sel}>
          <option value="">{t("stage")}…</option>
          {stages.map((st) => <option key={st.key} value={st.key}>{st.name}</option>)}
        </select>
      )}
      {can.close && !archived && statuses.length > 1 && (
        <select
          aria-label={t("close")}
          value=""
          disabled={pending}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "won" || v === "open") run({ kind: "status", status: v });
            else if (v === "lost" || v === "abandoned") { setClosing(v); setPick(""); setDetails(""); }
          }}
          className={sel}
        >
          <option value="">{t("close")}…</option>
          {statuses.filter((x) => x !== "open").map((x) => <option key={x} value={x}>{tw(`item.close.${x as "won"}`)}</option>)}
          <option value="open">{t("reopen")}</option>
        </select>
      )}
      {can.write && <button type="button" disabled={pending} onClick={() => run({ kind: archived ? "unarchive" : "archive" })} className="h-9 rounded-[10px] border border-line bg-surface px-3">{archived ? t("unarchive") : t("archive")}</button>}
      {can.export && (
        <a href={all ? exportHref : `/api/work/export?${new URLSearchParams([...new URLSearchParams(exportHref.split("?")[1] ?? ""), ["ids", ids.join(",")]])}`} className="flex h-9 items-center gap-1.5 rounded-[10px] border border-line bg-surface px-3">
          <Icon name="download" size={15} />
          {t("export")}
        </a>
      )}
      {can.delete && (
        <ConfirmDelete
          action={async (word) => {
            const r = await bulkCardsAction(target, { kind: "delete", word });
            if (!r.ok) return r;
            clear();
            setMsg({ ok: !r.failed, text: t("deleted", { n: r.done }) });
            router.refresh();
            return { ok: true as const };
          }}
          title={t("deleteTitle", { n: count })}
          body={t("deleteBody")}
        />
      )}
      <button type="button" onClick={clear} className="text-muted underline">{t("clear")}</button>
      {msg && <span role="status" className={msg.ok ? "text-emerald-700" : "text-danger"}>{msg.text}</span>}

      {closing && (
        <div role="dialog" aria-modal="true" aria-labelledby="bulk-close" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setClosing(null)}>
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-surface p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 id="bulk-close" className="text-lg font-bold">{t("closeTitle", { n: count, status: tw(`item.close.${closing}`) })}</h2>
            {reasons.length > 0 && (
              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-semibold">{tw("item.reason")}</legend>
                {[...reasons, OTHER].map((r) => (
                  <label key={r} className="flex items-center gap-2 text-sm">
                    <input type="radio" name="bulk-reason" checked={pick === r} onChange={() => setPick(r)} />
                    {r === OTHER ? tw("item.otherReasonPick") : r}
                  </label>
                ))}
              </fieldset>
            )}
            <label className="block space-y-1.5 text-sm">
              <span className="font-semibold">{pick === OTHER || !reasons.length ? tw("item.otherReasonWrite") : tw("item.details")}</span>
              <textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={3} className="w-full rounded-xl border border-line px-3 py-2 outline-none focus:border-brand" />
            </label>
            <div className="flex gap-2">
              <button
                disabled={pending || (reasons.length ? !pick || (pick === OTHER && !details.trim()) : !details.trim())}
                onClick={() => run({ kind: "status", status: closing, reason: reasons.length ? reason : details.trim() })}
                className="h-11 flex-1 rounded-xl bg-brand font-semibold text-brand-ink disabled:opacity-50"
              >
                {t("closeConfirm", { n: count })}
              </button>
              <button onClick={() => setClosing(null)} className="h-11 rounded-xl border border-line px-4 text-sm">{tw("item.cancel")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
