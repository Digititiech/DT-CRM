"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Decision, Issue } from "@/lib/contacts/import-csv";
import { formatPhone } from "@/lib/ui/phone";
import { checkImportAction, readImportAction, runImportAction } from "./actions";

type Data<T extends (...a: never[]) => Promise<unknown>> = Extract<Awaited<ReturnType<T>>, { ok: true }>["data"];
type Read = Data<typeof readImportAction>;
type Check = Data<typeof checkImportAction>;
type Done = Data<typeof runImportAction>;
const BASE = ["name", "phone", "email", "tags", "owner"] as const;
const btn = "h-10 rounded-[10px] border border-line bg-surface px-4 text-sm font-semibold disabled:opacity-60";
const primary = "h-10 rounded-[10px] bg-brand px-5 text-sm font-semibold text-brand-ink disabled:opacity-60";

/**
 * Importing in steps: the file, what each column is, a trial run that saves nothing, a decision about customers already
 * there, then the result with everything that was left out (order of 2027-01-02, item 9).
 */
export function ImportForm() {
  const t = useTranslations("contacts.import");
  const locale = useLocale();
  const [file, setFile] = useState<File | null>(null);
  const [read, setRead] = useState<Read | null>(null);
  const [map, setMap] = useState<(string | null)[]>([]);
  const [check, setCheck] = useState<Check | null>(null);
  const [decision, setDecision] = useState<Decision | "">("");
  const [done, setDone] = useState<Done | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const form = (more: Record<string, string> = {}) => {
    const f = new FormData();
    f.set("file", file!);
    f.set("map", JSON.stringify(map));
    for (const [k, v] of Object.entries(more)) f.set(k, v);
    return f;
  };
  const go = <T,>(fn: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>, then: (d: T) => void) =>
    start(async () => {
      setError(null);
      const r = await fn().catch(() => ({ ok: false as const, error: t("failed") }));
      if (r.ok) then(r.data);
      else setError(r.error);
    });
  const reset = () => (setFile(null), setRead(null), setMap([]), setCheck(null), setDecision(""), setDone(null), setError(null));
  const label = (k: string) => (k.startsWith("custom:") ? (read?.custom.find((c) => c.key === k)?.[locale === "en" ? "labelEn" : "labelAr"] ?? k) : t(`col_${k}` as "col_name"));
  const step = done ? 4 : check ? 3 : read ? 2 : 1;
  return (
    <section className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-4 sm:p-5">
      <ol className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
        {[1, 2, 3, 4].map((n) => <li key={n} aria-current={n === step ? "step" : undefined} className={n === step ? "font-bold text-brand" : n < step ? "text-emerald-800" : "text-subtle"}>{n < step ? "✓" : `${n}.`} {t(`s${n}` as "s1")}</li>)}
      </ol>

      {step === 1 && (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            {t("file")}
            <input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => (setFile(e.target.files?.[0] ?? null), setError(null))} className="max-w-full text-sm font-normal" />
          </label>
          <button type="button" disabled={!file || pending} onClick={() => go(() => readImportAction(form()), (d) => (setRead(d), setMap(d.columns.map((c) => c.target))))} className={`${primary} self-start`}>{pending ? t("reading") : t("read")}</button>
        </div>
      )}

      {step === 2 && read && (
        <div className="flex flex-col gap-3">
          <p className="text-sm">{t("found", { n: read.total, file: file?.name ?? "" })}</p>
          <p className="text-sm text-muted">{t("mapHelp")}</p>
          <ul className="flex flex-col divide-y divide-line-soft rounded-[10px] border border-line-soft">
            {read.columns.map((c, i) => (
              <li key={i} className="grid gap-2 p-3 sm:grid-cols-[1fr_220px] sm:items-center">
                <div className="min-w-0">
                  <div className="truncate font-semibold" dir="auto">{c.head || t("noHead", { n: i + 1 })}</div>
                  <div className="truncate text-xs text-subtle" dir="auto">{c.sample.join(" · ") || t("emptyCol")}</div>
                </div>
                <select aria-label={t("mapTo", { col: c.head || String(i + 1) })} value={map[i] ?? ""} onChange={(e) => setMap(map.map((m, j) => (j === i ? e.target.value || null : m)))} className={`h-10 w-full rounded-[10px] border bg-surface px-2 text-sm ${map[i] ? "border-brand font-semibold" : "border-line text-muted"}`}>
                  <option value="">{t("ignore")}</option>
                  {[...BASE, ...read.custom.map((x) => x.key)].map((k) => <option key={k} value={k} disabled={map.some((m, j) => m === k && j !== i)}>{label(k)}</option>)}
                </select>
              </li>
            ))}
          </ul>
          {!map.includes("phone") && <p role="alert" className="text-sm text-danger">{t("needPhone")}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending || !map.includes("phone")} onClick={() => go(() => checkImportAction(form()), setCheck)} className={primary}>{pending ? t("checking") : t("check")}</button>
            <button type="button" disabled={pending} onClick={reset} className={btn}>{t("other")}</button>
          </div>
        </div>
      )}

      {step === 3 && check && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted">{t("nothingYet")}</p>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {([["fresh", check.fresh], ["existing", check.existing], ["left", check.skipped.length]] as const).map(([k, n]) => (
              <div key={k} className="rounded-[10px] bg-background p-3">
                <dd className="text-2xl font-bold">{n.toLocaleString("en")}</dd>
                <dt className="text-xs text-muted">{t(`n_${k}`)}</dt>
              </div>
            ))}
          </dl>
          {check.existing > 0 && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-semibold">{t("decide", { n: check.existing })}</legend>
              <ul className="mb-1 text-xs text-muted">{check.examples.map((x) => <li key={x.row}>{t("example", { row: x.row, name: x.name || "—" })} <bdi dir="ltr">{/^\d+$/.test(x.phone) ? formatPhone(x.phone) : ""}</bdi></li>)}</ul>
              {(["skip", "fill", "overwrite"] as const).map((k) => (
                <label key={k} className={`flex cursor-pointer items-start gap-3 rounded-[10px] border p-3 text-sm ${decision === k ? "border-brand bg-brand-soft" : "border-line"}`}>
                  <input type="radio" name="decision" checked={decision === k} onChange={() => setDecision(k)} className="mt-0.5 h-4 w-4 accent-brand" />
                  <span><span className="block font-semibold">{t(`d_${k}`)}</span><span className="text-muted">{t(`d_${k}Help`)}</span></span>
                </label>
              ))}
            </fieldset>
          )}
          <Issues title={t("leftOut")} rows={check.skipped} />
          <Issues title={t("notes")} rows={check.notes} />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending || (check.existing > 0 ? !decision : !check.fresh)} onClick={() => go(() => runImportAction(form({ decision: check.existing ? decision : "skip" })), setDone)} className={primary}>
              {pending ? t("importing") : t("import", { n: check.fresh + (decision && decision !== "skip" ? check.existing : 0) })}
            </button>
            <button type="button" disabled={pending} onClick={() => (setCheck(null), setDecision(""))} className={btn}>{t("backMap")}</button>
          </div>
          {check.existing > 0 && !decision && <p className="text-sm text-amber-800">{t("mustDecide")}</p>}
        </div>
      )}

      {done && (
        <div className="flex flex-col gap-4">
          <p role="status" className="rounded-xl bg-green-50 p-3 text-green-900">{t("done", { created: done.created, updated: done.updated })}</p>
          <Issues title={t("leftOut")} rows={done.skipped} download />
          <Issues title={t("notes")} rows={done.notes} download />
          <div className="flex flex-wrap gap-2">
            <Link href="/contacts" className={`${primary} flex items-center`}>{t("open")}</Link>
            <button type="button" onClick={reset} className={btn}>{t("another")}</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    </section>
  );
}

/** Rows left out or values not used: the row as Excel numbers it, why, and what was in it. */
function Issues({ title, rows, download }: { title: string; rows: Issue[]; download?: boolean }) {
  const t = useTranslations("contacts.import");
  if (!rows.length) return null;
  const why = (x: Issue) => t(`r_${x.reason.replace(/ /g, "_")}` as "r_no_phone", { detail: x.detail ?? "" });
  const save = () => {
    const q = (v: string) => (/^[=+\-@]/.test(v) ? `'${v}` : /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const csv = "\uFEFF" + [[t("rowCol"), t("whyCol")], ...rows.map((x) => [String(x.row), why(x)])].map((r) => r.map(q).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = "import-report.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <details open={rows.length <= 10} className="rounded-[10px] border border-line-soft p-3 text-sm">
      <summary className="cursor-pointer font-semibold">{title} ({rows.length.toLocaleString("en")})</summary>
      <ul className="mt-2 flex max-h-64 flex-col gap-1 overflow-y-auto text-[13px]">
        {rows.slice(0, 200).map((x, i) => <li key={i} className="break-words"><span className="text-muted">{t("row", { row: x.row })}:</span> {why(x)}</li>)}
      </ul>
      {rows.length > 200 && <p className="mt-1 text-xs text-muted">{t("first200")}</p>}
      {download && <button type="button" onClick={save} className="mt-2 text-sm font-semibold text-brand underline">{t("report")}</button>}
    </details>
  );
}
