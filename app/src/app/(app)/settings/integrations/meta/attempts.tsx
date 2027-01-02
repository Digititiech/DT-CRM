"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useDates } from "@/lib/use-dates";
import type { Attempt, Code } from "@/lib/meta/discover";

export type AttemptRow = Attempt & { id: string; at: string };
type T = ReturnType<typeof useTranslations<"meta">>;

const meta = (t: T, c: Code | null) => (c ? t("codeIs", { code: [c.code, c.subcode].filter(Boolean).join("/") || "0" }) + (c.trace ? ` · ${c.trace}` : "") : "");
/** One attempt as label and value lines: the same text is shown and copied. */
function lines(t: T, a: AttemptRow): [string, string][] {
  const list = (x: string[]) => x.join("، ") || t("l_none");
  const named = (["page", "instagram"] as const).map((k) => `${t(`k_${k}`)}: ${a.named[k].all ? t("l_all") : list(a.named[k].ids)}`).join(" · ");
  const talked = a.access !== null || a.received.length > 0 || a.named.page.all || a.named.page.ids.length > 0;
  return [
    ...(talked ? ([
      [t("l_portfolio"), a.portfolio ? [a.portfolio.name, a.portfolio.id].filter(Boolean).join(" · ") : t("l_portfolioUnknown")],
      ...(a.access ? [[t("l_access"), t(`l_access_${a.access}`)]] : []),
      [t("l_named"), named],
      [t("l_received"), list(a.received.map((x) => `${x.name} (${x.id})`))],
    ] as [string, string][]) : []),
    ...(a.rejected.length ? [[t("l_rejected"), a.rejected.map((x) => `${x.name ?? t(`k_${x.kind}`)} (${x.id}): ${[t(`w_${x.reason}`), meta(t, x.code)].filter(Boolean).join("، ")}`).join("\n")] as [string, string]] : []),
    ...(a.missing.length ? [[t("l_missing"), a.missing.join("، ")] as [string, string]] : []),
    ...(a.failed.length ? [[t("l_failed"), a.failed.map((x) => `${x.step}: ${meta(t, x.code)}`).join("\n")] as [string, string]] : []),
  ];
}

/** Why the last sign-in gave nothing, and what to do about it. */
export function Verdict({ a }: { a: AttemptRow }) {
  const t = useTranslations("meta");
  if (a.outcome === "ok") return null;
  return (
    <div role="alert" className="space-y-1 rounded-[14px] border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      <p className="font-semibold">{t(`d_${a.outcome}`)}</p>
      <p><b>{t("next")}</b> {t(`n_${a.outcome}`)}</p>
    </div>
  );
}

export function Attempts({ rows, open }: { rows: AttemptRow[]; open: boolean }) {
  const t = useTranslations("meta");
  const dt = useDates();
  const [copied, setCopied] = useState(false);
  if (!rows.length) return null;
  const text = () => rows.map((a) => [dt.at(a.at), t(`d_${a.outcome}`), ...lines(t, a).map(([k, v]) => `${k}: ${v}`)].join("\n")).join("\n\n");
  return (
    <details open={open} className="rounded-[14px] border border-line bg-surface p-5">
      <summary className="cursor-pointer font-bold">{t("log")} ({rows.length})</summary>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">{t("logHelp")}</p>
        <button type="button" onClick={() => void navigator.clipboard.writeText(text()).then(() => setCopied(true))} className="h-9 rounded-[10px] border border-line px-3 text-sm font-semibold">{t(copied ? "copied" : "copy")}</button>
      </div>
      <ol className="mt-3 divide-y divide-line-soft">
        {rows.map((a) => (
          <li key={a.id} className="space-y-2 py-3 text-sm">
            <p className="flex flex-wrap gap-x-3"><b className="tabular-nums">{dt.at(a.at)}</b><span className={a.outcome === "ok" ? "text-green-800" : "text-amber-900"}>{t(`d_${a.outcome}`)}</span></p>
            <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[150px_1fr]">
              {lines(t, a).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted">{k}</dt>
                  <dd className="min-w-0 whitespace-pre-line [overflow-wrap:anywhere]"><bdi>{v}</bdi></dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ol>
    </details>
  );
}
