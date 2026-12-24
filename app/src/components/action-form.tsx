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

export { btnCls, inputCls } from "./ui-classes";
