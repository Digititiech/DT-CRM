"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { authClient } from "@/lib/auth-client";
import { btnCls, inputCls } from "@/components/ui-classes";

/** Turn two-step sign-in on (password → scan → first code → backup codes) or off (password). */
export function TwoFactorPanel({ on }: { on: boolean }) {
  const t = useTranslations("platform.security");
  const router = useRouter();
  const [setup, setSetup] = useState<{ qr: string; secret: string; codes: string[] } | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = (fn: (f: FormData) => Promise<string | null>) => async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setError("");
    const err = await fn(new FormData(form)).catch(() => t("failed"));
    setBusy(false);
    if (err) setError(err);
  };
  const begin = run(async (f) => {
    const r = await authClient.twoFactor.enable({ password: String(f.get("password")) });
    if (r.error || !("totpURI" in r.data)) return t("wrongPassword");
    const QR = await import("qrcode");
    setSetup({ qr: await QR.toDataURL(r.data.totpURI, { width: 220, margin: 1 }), secret: new URL(r.data.totpURI).searchParams.get("secret") ?? "", codes: r.data.backupCodes });
    return null;
  });
  const confirm = run(async (f) => {
    const r = await authClient.twoFactor.verifyTotp({ code: String(f.get("code")).replace(/\s/g, "") });
    if (r.error) return t("wrongCode");
    setDone(true);
    return null;
  });
  const off = run(async (f) => {
    const r = await authClient.twoFactor.disable({ password: String(f.get("password")) });
    if (r.error) return t("wrongPassword");
    router.refresh();
    return null;
  });

  const card = "flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-5";
  const err = error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>;
  const password = (
    <label className="grid gap-1 text-sm">
      {t("password")}
      <input name="password" type="password" required dir="ltr" autoComplete="current-password" className={inputCls} />
    </label>
  );

  if (setup && done)
    return (
      <section className={card}>
        <p className="rounded-[10px] bg-green-50 px-4 py-2.5 text-sm font-semibold text-green-900">{t("isOn")}</p>
        <div>
          <h2 className="font-bold">{t("backupTitle")}</h2>
          <p className="text-sm text-muted">{t("backupHelp")}</p>
        </div>
        <ul dir="ltr" className="grid grid-cols-2 gap-2 rounded-[10px] bg-background p-4 font-mono text-sm">{setup.codes.map((c) => <li key={c}>{c}</li>)}</ul>
        <button className={`${btnCls} self-start`} onClick={() => (setSetup(null), router.refresh())}>{t("saved")}</button>
      </section>
    );
  if (setup)
    return (
      <form onSubmit={confirm} className={card}>
        <p className="text-sm">{t("scan")}</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={setup.qr} alt={t("qrAlt")} width={220} height={220} className="self-center rounded-lg bg-white" />
        <p className="text-xs text-muted">{t("manual")} <code dir="ltr" className="break-all font-mono">{setup.secret}</code></p>
        <label className="grid gap-1 text-sm">
          {t("code")}
          <input name="code" required dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={7} className={inputCls} />
        </label>
        {err}
        <button disabled={busy} className={`${btnCls} self-start`}>{t("confirm")}</button>
      </form>
    );
  return (
    <form key={String(on)} onSubmit={on ? off : begin} className={card}>
      <p className={`rounded-[10px] px-4 py-2.5 text-sm font-semibold ${on ? "bg-green-50 text-green-900" : "bg-amber-50 text-amber-900"}`}>{t(on ? "isOn" : "isOff")}</p>
      {password}
      {err}
      <button disabled={busy} className={`${btnCls} self-start`}>{t(on ? "turnOff" : "turnOn")}</button>
    </form>
  );
}
