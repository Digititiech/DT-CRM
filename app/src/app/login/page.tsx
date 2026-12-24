"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { authClient } from "@/lib/auth-client";

export default function LoginPage() {
  const t = useTranslations("login");
  const router = useRouter();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(false);
    const f = new FormData(e.currentTarget);
    const res = await authClient.signIn.email({
      email: String(f.get("email")),
      password: String(f.get("password")),
    });
    setBusy(false);
    if (res.error) setError(true);
    else router.replace("/");
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <form onSubmit={onSubmit} className="w-full max-w-sm space-y-4 rounded-xl border border-line bg-surface p-6 shadow-sm">
        <h1 className="text-xl font-semibold">{t("title")}</h1>
        <label className="block space-y-1">
          <span className="text-sm text-muted">{t("email")}</span>
          <input name="email" type="email" required dir="ltr" autoComplete="username"
            className="w-full rounded-md border border-line px-3 py-2 outline-none focus:border-brand" />
        </label>
        <label className="block space-y-1">
          <span className="text-sm text-muted">{t("password")}</span>
          <input name="password" type="password" required dir="ltr" autoComplete="current-password"
            className="w-full rounded-md border border-line px-3 py-2 outline-none focus:border-brand" />
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{t("error")}</p>}
        <button disabled={busy} className="w-full rounded-md bg-brand px-3 py-2 font-medium text-brand-ink disabled:opacity-60">
          {t("submit")}
        </button>
        <Link href="/forgot" className="block text-center text-sm text-brand">{t("forgot")}</Link>
      </form>
    </main>
  );
}
