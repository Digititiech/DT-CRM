"use client";
import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { forgotAction } from "./actions";

export function ForgotForm() {
  const t = useTranslations("password");
  const [state, action, pending] = useActionState(forgotAction, null);
  if (state?.ok) return <p role="status" className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">{t("forgotSent")}</p>;
  return (
    <form action={action} className="space-y-4">
      <label className="block space-y-1.5 text-sm">
        <span className="font-semibold">{t("email")}</span>
        <input name="email" type="email" required autoComplete="email" dir="ltr" className="h-11 w-full rounded-xl border border-line bg-surface px-3 outline-none focus:border-brand" />
      </label>
      <button disabled={pending} className="h-11 w-full rounded-xl bg-brand font-semibold text-brand-ink disabled:opacity-50">{t("send")}</button>
      <Link href="/login" className="block text-center text-sm text-muted">{t("toLogin")}</Link>
    </form>
  );
}
