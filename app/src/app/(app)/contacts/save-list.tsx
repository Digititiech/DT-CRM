"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { saveListAction } from "./actions";

/** "Save this filter as a list". */
export function SaveList({ query, canShare }: { query: string; canShare: boolean }) {
  const t = useTranslations("contacts.lists");
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="self-start text-sm font-semibold text-brand">
        ★ {t("save")}
      </button>
    );
  return (
    <form
      action={(f) =>
        start(async () => {
          const r = await saveListAction(query, f);
          if (r.ok) setOpen(false);
          else setErr(r.error);
        })
      }
      className="flex flex-wrap items-center gap-2 text-sm"
    >
      <input name="name" required autoFocus placeholder={t("name")} aria-label={t("name")} className="h-9 w-56 rounded-[10px] border border-line px-3 outline-none focus:border-brand" />
      {canShare && (
        <label className="flex items-center gap-1.5">
          <input type="checkbox" name="shared" /> {t("shared")}
        </label>
      )}
      <button disabled={pending} className="h-9 rounded-[10px] bg-brand px-4 font-semibold text-brand-ink disabled:opacity-60">{t("saveShort")}</button>
      <button type="button" onClick={() => setOpen(false)} className="text-muted">{t("cancel")}</button>
      {err && <span role="alert" className="text-danger">{err}</span>}
    </form>
  );
}
