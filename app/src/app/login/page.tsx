"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { authClient } from "@/lib/auth-client";
import { ClientBrandMark } from "@/components/brand/brand-context";

export default function LoginPage() {
  const t = useTranslations("login");
  const router = useRouter();
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<"password" | "code" | "backup">("password");

  async function onCode(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(false);
    const f = new FormData(e.currentTarget);
    const code = String(f.get("code")).trim();
    const trustDevice = f.get("trust") === "on";
    const res = step === "backup" ? await authClient.twoFactor.verifyBackupCode({ code }) : await authClient.twoFactor.verifyTotp({ code: code.replace(/\s/g, ""), trustDevice });
    setBusy(false);
    if (res.error) setError(true);
    else router.replace("/");
  }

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
    else if (res.data && "twoFactorRedirect" in res.data) setStep("code");
    else router.replace("/");
  }

  const field = "h-12 w-full rounded-xl border border-gray-300 px-3.5 text-[15px] outline-none focus:border-brand";
  return (
    <main className="flex min-h-screen flex-wrap bg-white">
      <section className="flex min-w-0 flex-[1_1_420px] items-center justify-center px-6 py-10">
        {step !== "password" ? (
          <form key={step} onSubmit={onCode} className="flex w-full max-w-[380px] flex-col gap-[18px]">
            <ClientBrandMark />
            <div>
              <h1 className="text-[26px] font-bold">{t("codeTitle")}</h1>
              <p className="text-gray-600">{t(step === "backup" ? "backupSub" : "codeSub")}</p>
            </div>
            <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
              {t(step === "backup" ? "backupCode" : "code")}
              <input name="code" required autoFocus dir="ltr" inputMode={step === "backup" ? "text" : "numeric"} autoComplete="one-time-code" maxLength={step === "backup" ? 20 : 7} className={field} />
            </label>
            {step === "code" && (
              <label className="flex items-center gap-2 text-[13px]">
                <input type="checkbox" name="trust" /> {t("trust")}
              </label>
            )}
            {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{t("codeError")}</p>}
            <button disabled={busy} className="h-12 rounded-xl bg-brand text-[15px] font-semibold text-brand-ink disabled:opacity-60">{t("submit")}</button>
            <button type="button" onClick={() => (setError(false), setStep(step === "backup" ? "code" : "backup"))} className="text-[13px] text-brand">{t(step === "backup" ? "useCode" : "useBackup")}</button>
          </form>
        ) : (
        <form onSubmit={onSubmit} className="flex w-full max-w-[380px] flex-col gap-[18px]">
          <ClientBrandMark />
          <div>
            <h1 className="text-[26px] font-bold">{t("welcome")}</h1>
            <p className="text-gray-600">{t("sub")}</p>
          </div>
          <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
            {t("email")}
            <input name="email" type="email" required dir="ltr" autoComplete="username" placeholder="name@company.ae" className={field} />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
            {t("password")}
            <input name="password" type="password" required dir="ltr" autoComplete="current-password" className={field} />
          </label>
          <div className="flex justify-between">
            <Link href="/help" className="text-[13px] text-brand">{t("help")}</Link>
            <Link href="/forgot" className="text-[13px] text-brand">{t("forgot")}</Link>
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{t("error")}</p>}
          <button disabled={busy} className="h-12 rounded-xl bg-brand text-[15px] font-semibold text-brand-ink disabled:opacity-60">{t("submit")}</button>
          <p className="text-[13px] text-gray-600">{t("newHere")} <a href="/site" className="text-brand">{t("aboutLink")}</a></p>
        </form>
        )}
      </section>
      <aside className="hidden flex-[1_1_420px] flex-col justify-center gap-6 bg-[#0B2E2B] px-14 py-10 text-white md:flex">
        <h2 className="max-w-md text-[28px] font-bold leading-snug">{t("asideTitle")}</h2>
        <ul className="space-y-3 text-[15px] text-teal-100">
          {(t.raw("asideList") as string[]).map((x) => (
            <li key={x}>• {x}</li>
          ))}
        </ul>
      </aside>
    </main>
  );
}
