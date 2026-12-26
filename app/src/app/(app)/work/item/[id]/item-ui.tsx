"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { closeAction, moveAction } from "../../actions";

/** Clickable stage stepper from the design. */
export function StageStepper({ id, stages, current, canMove }: { id: string; stages: { key: string; name: string }[]; current: string; canMove: boolean }) {
  const t = useTranslations("work.item");
  const [stage, setStage] = useState(current);
  const [pending, start] = useTransition();
  const at = stages.findIndex((s) => s.key === stage);
  return (
    <ol aria-label={t("stages")} className="flex flex-wrap gap-1.5">
      {stages.map((s, i) => {
        const cls = i < at ? "bg-teal-100 text-brand-dark" : i === at ? "bg-brand text-white font-bold" : "bg-line-soft text-gray-600";
        return (
          <li key={s.key}>
            <button
              type="button"
              disabled={!canMove || pending || i === at}
              aria-current={i === at ? "step" : undefined}
              onClick={() =>
                start(async () => {
                  const prev = stage;
                  setStage(s.key);
                  const r = await moveAction(id, s.key);
                  if (!r.ok) setStage(prev);
                })
              }
              className={`h-9 rounded-full px-4 text-[13px] transition ${cls} ${canMove && i !== at ? "hover:ring-2 hover:ring-brand/30" : ""}`}
            >
              {s.name}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

const OTHER = "__other__";

/** Won / lost / abandoned buttons; lost and abandoned open a dialog with the required reason. */
export function CloseButtons({
  id,
  statuses,
  abandonedReasons,
  lostReasons = [],
  lostNeedsReason,
  status,
}: {
  id: string;
  statuses: string[];
  abandonedReasons: string[];
  lostReasons?: string[];
  lostNeedsReason: boolean;
  status: string;
}) {
  const t = useTranslations("work.item");
  const [open, setOpen] = useState<null | "lost" | "abandoned">(null);
  const [pick, setPick] = useState("");
  const [details, setDetails] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (st: "won" | "lost" | "abandoned" | "open", reason: string) =>
    start(async () => {
      const r = await closeAction(id, st, reason);
      if (r.ok) setOpen(null);
      setErr(r.ok ? null : r.error);
    });
  if (status !== "open")
    return (
      <button disabled={pending} onClick={() => run("open", "")} className="h-10 rounded-[10px] border border-line bg-surface px-3.5 text-[13px] hover:bg-background">
        {t("reopen")}
      </button>
    );
  const needReason = open === "abandoned" || (open === "lost" && lostNeedsReason);
  // "Other" keeps the list short: the employee writes the reason itself.
  const other = pick === OTHER;
  const reason = [other ? t("otherReason") : pick, details.trim()].filter(Boolean).join(" — ");
  const list = open === "abandoned" ? abandonedReasons : lostReasons;
  return (
    <>
      {err && !open && <span role="alert" className="self-center text-xs text-danger">{err}</span>}
      {statuses.includes("lost") && (
        <button onClick={() => { setOpen("lost"); setPick(""); setDetails(""); setErr(null); }} className="h-10 rounded-[10px] border border-red-200 bg-surface px-3.5 text-[13px] text-red-700 hover:bg-red-50">{t("close.lost")}</button>
      )}
      {statuses.includes("abandoned") && (
        <button onClick={() => { setOpen("abandoned"); setPick(""); setDetails(""); setErr(null); }} className="h-10 rounded-[10px] border border-line bg-surface px-3.5 text-[13px] text-gray-700 hover:bg-background">{t("close.abandoned")}</button>
      )}
      {statuses.includes("won") && (
        <button disabled={pending} onClick={() => run("won", "")} className="h-10 rounded-[10px] bg-green-700 px-4 text-[13px] font-semibold text-white hover:bg-green-800">{t("close.won")}</button>
      )}
      {open && (
        <div role="dialog" aria-modal="true" aria-labelledby="close-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setOpen(null)}>
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-surface p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 id="close-title" className="text-lg font-bold">{t("closeTitle", { status: t(`close.${open}`) })}</h2>
            <p className="text-sm text-muted">{needReason ? t("reasonRequired") : t("reasonOptional")}</p>
            {(open === "abandoned" ? abandonedReasons : lostReasons).length > 0 && (
              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-semibold">{t("reason")} <span className="text-danger">*</span></legend>
                {list.map((r) => (
                  <label key={r} className="flex items-center gap-2 text-sm">
                    <input type="radio" name="reason" value={r} checked={pick === r} onChange={() => setPick(r)} />
                    {r}
                  </label>
                ))}
                <label className="flex items-center gap-2 text-sm">
                  <input type="radio" name="reason" value={OTHER} checked={other} onChange={() => setPick(OTHER)} />
                  {t("otherReasonPick")}
                </label>
              </fieldset>
            )}
            <label className="block space-y-1.5 text-sm">
              <span className="font-semibold">{other ? t("otherReasonWrite") : open === "lost" && !lostReasons.length ? t("reason") : t("details")}{(other || (open === "lost" && lostNeedsReason && !lostReasons.length)) && <span className="text-danger"> *</span>}</span>
              <textarea autoFocus={other} value={details} onChange={(e) => setDetails(e.target.value)} rows={3} className="w-full rounded-xl border border-line px-3 py-2 outline-none focus:border-brand" />
            </label>
            {err && <p role="alert" className="text-sm text-danger">{err}</p>}
            <div className="flex gap-2">
              <button
                disabled={pending || (other && !details.trim()) || (open === "abandoned" && !pick) || (open === "lost" && lostNeedsReason && (lostReasons.length ? !pick : !details.trim()))}
                onClick={() => run(open, reason)}
                className="h-11 flex-1 rounded-xl bg-brand font-semibold text-brand-ink disabled:opacity-50"
              >
                {t("confirm")}
              </button>
              <button onClick={() => setOpen(null)} className="h-11 rounded-xl border border-line px-4 text-sm">{t("cancel")}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
