"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { importContactsAction, type ImportState } from "./actions";

export function ImportForm() {
  const t = useTranslations("contacts.import");
  const [state, action, pending] = useActionState<ImportState, FormData>(importContactsAction, null);
  return (
    <form action={action} className="mt-2 grid gap-3">
      <input type="file" name="file" accept=".csv,text/csv" required aria-label={t("step3")} className="text-sm" />
      <button disabled={pending} className="h-10 justify-self-start rounded-[10px] bg-brand px-5 text-sm font-semibold text-brand-ink disabled:opacity-60">{pending ? t("importing") : t("import")}</button>
      {state?.ok && (
        <div role="status" className="rounded-xl bg-green-50 p-3 text-green-900">
          {t("done", { created: state.created, updated: state.updated })}
          {state.skipped.length > 0 && (
            <details className="mt-1">
              <summary className="cursor-pointer text-sm">{t("skipped", { n: state.skipped.length })}</summary>
              <ul className="mt-1 text-xs">{state.skipped.slice(0, 50).map((x) => <li key={x.row}>{t("row", { row: x.row })}</li>)}</ul>
            </details>
          )}
        </div>
      )}
      {state && !state.ok && <p role="alert" className="text-sm text-danger">{state.error}</p>}
    </form>
  );
}
