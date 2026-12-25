"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { saveSmtpAction } from "../actions";

type V = { provider: "gmail" | "smtp"; host: string; port: number; secure: boolean; user: string; fromName: string; fromEmail: string; hasPassword: boolean };

/** Platform mail: Gmail (address + app password) or the platform's own SMTP server. */
export function PlatformMailForm({ initial }: { initial: V }) {
  const t = useTranslations("mailSettings");
  const [provider, setProvider] = useState(initial.provider);
  const gmail = provider === "gmail";
  return (
    <ActionForm action={saveSmtpAction} className="grid gap-3">
      <fieldset className="flex flex-wrap gap-4 text-sm">
        <legend className="mb-1 font-semibold">{t("provider")}</legend>
        {(["gmail", "smtp"] as const).map((p) => (
          <label key={p} className="flex items-center gap-2">
            <input type="radio" name="provider" value={p} checked={provider === p} onChange={() => setProvider(p)} />
            {t(`provider_${p}`)}
          </label>
        ))}
      </fieldset>
      {!gmail && (
        <>
          <div className="grid grid-cols-[1fr_7rem] gap-2">
            <label className="grid gap-1 text-sm"><span>{t("host")}</span><input name="host" defaultValue={initial.provider === "smtp" ? initial.host : ""} required dir="ltr" className={inputCls} /></label>
            <label className="grid gap-1 text-sm"><span>{t("port")}</span><input name="port" type="number" defaultValue={initial.provider === "smtp" ? initial.port : 587} required dir="ltr" className={inputCls} /></label>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="secure" defaultChecked={initial.secure} />{t("secure")}</label>
        </>
      )}
      <label className="grid gap-1 text-sm"><span>{gmail ? t("gmail") : t("user")}</span><input name="user" type={gmail ? "email" : "text"} defaultValue={initial.user} required dir="ltr" autoComplete="off" className={inputCls} /></label>
      <label className="grid gap-1 text-sm">
        <span>{gmail ? t("appPass") : t("pass")}</span>
        <input name="pass" type="password" dir="ltr" autoComplete="new-password" placeholder={initial.hasPassword ? t("passKept") : ""} className={inputCls} />
        <span className="text-xs text-subtle">{gmail ? t("gmailHelp") : t("passHelp")}</span>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-sm"><span>{t("fromName")}</span><input name="fromName" defaultValue={initial.fromName} className={inputCls} /></label>
        <label className="grid gap-1 text-sm"><span>{t("fromEmail")}</span><input name="fromEmail" type="email" defaultValue={initial.fromEmail} dir="ltr" className={inputCls} /></label>
      </div>
      <p className="text-xs text-muted">{t("companiesNote")}</p>
      <button className={btnCls}>{t("save")}</button>
    </ActionForm>
  );
}
