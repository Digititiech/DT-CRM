"use client";
import { useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";

type Result = { ok: boolean; error?: string } | void | undefined;

/**
 * Every delete in the app: a dialog that says what goes and what stays, and a
 * button that works only once the word «حذف» is typed. The action gets the word
 * too and checks it again on the server.
 */
export function ConfirmDelete({
  action,
  title,
  body,
  label,
  variant = "button",
  redirectTo,
  word,
  refresh = true,
}: {
  action: (word: string) => Promise<Result>;
  /** e.g. «حذف العميل مريم» */
  title: string;
  /** What is deleted and what stays. */
  body?: string;
  /** Button text; defaults to «حذف». */
  label?: string;
  variant?: "button" | "icon" | "link";
  redirectTo?: string;
  /** Override the word to type (e.g. «أرشفة» for companies). */
  word?: string;
  /** false for a change kept on the page until the user saves (e.g. removing a field row). */
  refresh?: boolean;
}) {
  const t = useTranslations("confirmDelete");
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const id = useId();
  const need = word ?? t("word");
  const ok = typed.trim().toLowerCase() === need.toLowerCase() || (!word && typed.trim().toLowerCase() === "delete");
  const open = () => {
    setTyped("");
    setErr(null);
    ref.current?.showModal();
  };
  const run = () =>
    start(async () => {
      const r = await action(typed.trim());
      if (r && !r.ok) return setErr(r.error ?? "error");
      ref.current?.close();
      if (redirectTo) router.push(redirectTo);
      else if (refresh) router.refresh();
    });
  const trigger =
    variant === "icon" ? (
      <button type="button" onClick={open} aria-label={title} title={title} className="rounded-lg p-1.5 text-muted hover:bg-red-50 hover:text-danger">
        <Icon name="trash" size={16} />
      </button>
    ) : variant === "link" ? (
      <button type="button" onClick={open} className="text-sm font-semibold text-danger hover:underline">
        {label ?? t("delete")}
      </button>
    ) : (
      <button type="button" onClick={open} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-red-200 px-3 text-sm font-semibold text-danger hover:bg-red-50">
        <Icon name="trash" size={15} />
        {label ?? t("delete")}
      </button>
    );
  return (
    <>
      {trigger}
      <dialog ref={ref} aria-labelledby={`${id}-t`} className="m-auto w-[min(92vw,420px)] rounded-[16px] border border-line p-0 shadow-xl backdrop:bg-black/40">
        {/* No <form> here: the dialog can sit inside another form (e.g. the fields editor). */}
        <div className="flex flex-col gap-3 p-5">
          <h2 id={`${id}-t`} className="text-lg font-bold text-danger">{title}</h2>
          {body && <p className="text-sm leading-6 text-ink">{body}</p>}
          <label className="flex flex-col gap-1.5 text-sm">
            {t("typeToConfirm", { word: need })}
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (ok) run();
                }
              }}
              autoComplete="off"
              className="h-10 rounded-[10px] border border-line px-3 outline-none focus:border-danger" />
          </label>
          {err && <p role="alert" className="text-sm text-danger">{err}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => ref.current?.close()} className="h-10 rounded-[10px] px-4 text-sm font-semibold text-muted">{t("cancel")}</button>
            <button type="button" onClick={run} disabled={!ok || pending} className="h-10 rounded-[10px] bg-danger px-4 text-sm font-semibold text-white disabled:opacity-40">{label ?? t("delete")}</button>
          </div>
        </div>
      </dialog>
    </>
  );
}
