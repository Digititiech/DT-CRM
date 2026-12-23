"use client";
import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";

type Result = { ok: true } | { ok: false; error: string };

/** A form that calls a server action and shows the result inline. */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
}: {
  action: (f: FormData) => Promise<Result>;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const t = useTranslations("settings");
  const ref = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form
      ref={ref}
      className={className}
      action={(f) =>
        start(async () => {
          const r = await action(f);
          setMsg(r.ok ? { ok: true, text: t("saved") } : { ok: false, text: r.error });
          if (r.ok && resetOnSuccess) ref.current?.reset();
        })
      }
    >
      <fieldset disabled={pending} className="contents">
        {children}
      </fieldset>
      {msg && (
        <p role="status" className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>
          {msg.text}
        </p>
      )}
    </form>
  );
}

export const inputCls = "w-full rounded-md border border-line bg-surface px-3 py-2 outline-none focus:border-brand";
export const btnCls = "rounded-md bg-brand px-4 py-2 font-medium text-brand-ink disabled:opacity-60";
