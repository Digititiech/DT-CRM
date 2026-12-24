"use client";
import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { setPasswordAction } from "./actions";

export function PasswordForm({ token }: { token: string }) {
  const t = useTranslations("password");
  const [state, action, pending] = useActionState(setPasswordAction.bind(null, token), null);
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
        <span className="font-semibold">{t("new")}</span>
        <input name="password" type="password" required minLength={10} autoComplete="new-password" dir="ltr" className={field} />
        <span className="text-xs text-subtle">{t("rule")}</span>
      </label>
      <label className="block space-y-1.5 text-sm">
        <span className="font-semibold">{t("confirm")}</span>
        <input name="confirm" type="password" required minLength={10} autoComplete="new-password" dir="ltr" className={field} />
      </label>
      <button disabled={pending} className="h-11 w-full rounded-xl bg-brand font-semibold text-brand-ink disabled:opacity-50">{t("save")}</button>
    </form>
  );
}
