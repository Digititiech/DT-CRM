"use client";
import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { setupAction } from "./actions";

export function SetupForm() {
  const t = useTranslations("setup");
  const [state, action, pending] = useActionState(setupAction, null);
  if (state?.ok)
    return (
      <div className="space-y-3">
        <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{t("done")}</p>
        <Link href="/login" className="block h-11 rounded-xl bg-brand text-center font-semibold leading-[2.75rem] text-brand-ink">{t("toLogin")}</Link>
      </div>
    );
  const field = "h-11 w-full rounded-xl border border-line bg-surface px-3 outline-none focus:border-brand";
  return (
    <form action={action} className="space-y-4">
      {state?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{t(`errors.${state.error}` as "errors.failed")}</p>}
      <label className="block space-y-1.5 text-sm">
        <span className="font-semibold">{t("code")}</span>
        <input name="code" required autoComplete="off" dir="ltr" className={field} />
        <span className="text-xs text-subtle">{t("codeHelp")}</span>
      </label>
      <label className="block space-y-1.5 text-sm">
        <span className="font-semibold">{t("name")}</span>
        <input name="name" required autoComplete="name" className={field} />
      </label>
      <label className="block space-y-1.5 text-sm">
        <span className="font-semibold">{t("email")}</span>
        <input name="email" type="email" required autoComplete="email" dir="ltr" className={field} />
      </label>
      <label className="block space-y-1.5 text-sm">
        <span className="font-semibold">{t("password")}</span>
        <input name="password" type="password" required minLength={12} autoComplete="new-password" dir="ltr" className={field} />
        <span className="text-xs text-subtle">{t("passwordHelp")}</span>
      </label>
      <button disabled={pending} className="h-11 w-full rounded-xl bg-brand font-semibold text-brand-ink disabled:opacity-50">{t("submit")}</button>
    </form>
  );
}
