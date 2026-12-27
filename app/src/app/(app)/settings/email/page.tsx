import { eq } from "drizzle-orm";
import { getTranslations, getFormatter } from "next-intl/server";
import { notFound } from "next/navigation";
import { requireSettings } from "@/lib/guard";
import { actorOf } from "@/lib/auth";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { ActionForm } from "@/components/action-form";
import { ConfirmDelete } from "@/components/confirm-delete";
import { btnCls, inputCls } from "@/components/ui-classes";
import { emailAllowed, listEmailAccounts } from "@/lib/email/service";
import { checkEmailNowAction, deleteEmailAccountAction, saveEmailAccountAction } from "./actions";

/** Email accounts as inbox channels (platform CRM only, owner 2026-12-27). */
export default async function EmailAccounts() {
  const u = await requireSettings("numbers");
  if (!u.companyId || !(await emailAllowed(u.companyId))) notFound();
  const t = await getTranslations("settings.email");
  const fmt = await getFormatter();
  const actor = actorOf(u);
  const accounts = await listEmailAccounts(actor);
  const { users, handlers } = await withActor(actor, async (tx) => ({
    users: await tx.select({ id: s.user.id, name: s.user.name }).from(s.user).where(eq(s.user.active, true)).orderBy(s.user.name),
    handlers: await tx.select().from(s.numberHandler),
  }));
  type A = (typeof accounts)[number];
  const fields = (a?: A) => {
    const hs = new Set(handlers.filter((h) => h.numberId === a?.numberId).map((h) => h.userId));
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm"><span className="text-muted">{t("address")}</span><input name="address" type="email" required defaultValue={a?.address} placeholder="support@dtcrm.cloud" className={inputCls} dir="ltr" /></label>
        <label className="space-y-1 text-sm"><span className="text-muted">{t("fromName")}</span><input name="fromName" defaultValue={a?.fromName} placeholder="DT-CRM" className={inputCls} /></label>
        <label className="space-y-1 text-sm"><span className="text-muted">{t("label")}</span><input name="label" defaultValue={a?.label} placeholder={t("labelPh")} className={inputCls} /></label>
        <label className="space-y-1 text-sm"><span className="text-muted">{t("username")}</span><input name="username" defaultValue={a?.username} placeholder={t("usernamePh")} className={inputCls} dir="ltr" /></label>
        <label className="space-y-1 text-sm"><span className="text-muted">{t("imap")}</span>
          <div className="flex gap-2"><input name="imapHost" required defaultValue={a?.imapHost ?? "imap.hostinger.com"} className={inputCls} dir="ltr" /><input name="imapPort" type="number" required defaultValue={a?.imapPort ?? 993} className={`${inputCls} w-24`} dir="ltr" /></div>
        </label>
        <label className="space-y-1 text-sm"><span className="text-muted">{t("smtp")}</span>
          <div className="flex gap-2"><input name="smtpHost" required defaultValue={a?.smtpHost ?? "smtp.hostinger.com"} className={inputCls} dir="ltr" /><input name="smtpPort" type="number" required defaultValue={a?.smtpPort ?? 465} className={`${inputCls} w-24`} dir="ltr" /></div>
        </label>
        <label className="space-y-1 text-sm"><span className="text-muted">{t("pass")}</span><input name="pass" type="password" autoComplete="new-password" required={!a} placeholder={a ? t("passKeep") : ""} className={inputCls} dir="ltr" /></label>
        <label className="space-y-1 text-sm"><span className="text-muted">{t("owner")}</span>
          <select name="owner" defaultValue={a?.ownerUserId ?? ""} className={inputCls}>
            <option value="">{t("noOwner")}</option>
            {users.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <fieldset className="space-y-1 sm:col-span-2">
          <legend className="text-sm text-muted">{t("handlers")}</legend>
          <div className="flex flex-wrap gap-3">
            {users.map((x) => (
              <label key={x.id} className="flex items-center gap-1 text-sm"><input type="checkbox" name="handlers" value={x.id} defaultChecked={hs.has(x.id)} /> {x.name}</label>
            ))}
          </div>
        </fieldset>
      </div>
    );
  };
  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-xl font-bold">{t("title")}</h1>
        <p className="mt-1 text-sm text-muted">{t("intro")}</p>
      </div>
      <ul className="space-y-4">
        {accounts.map((a) => (
          <li key={a.numberId} className="space-y-3 rounded-lg border border-line bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold" dir="ltr">{a.address}</div>
                <div className={`text-xs ${a.lastError ? "text-red-700" : "text-subtle"}`}>
                  {a.lastError ? t("error", { error: a.lastError }) : a.lastCheckAt ? t("checked", { at: fmt.dateTime(a.lastCheckAt, { dateStyle: "short", timeStyle: "short" }) }) : t("notYet")}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <ActionForm action={checkEmailNowAction.bind(null, a.numberId)}><button className={btnCls}>{t("checkNow")}</button></ActionForm>
                <ConfirmDelete action={deleteEmailAccountAction.bind(null, a.numberId)} title={t("deleteTitle", { address: a.address })} body={t("deleteBody")} label={t("delete")} />
              </div>
            </div>
            <details>
              <summary className="cursor-pointer text-sm text-brand">{t("edit")}</summary>
              <ActionForm action={saveEmailAccountAction.bind(null, a.numberId)} className="mt-3 space-y-3">
                {fields(a)}
                <button className={btnCls}>{t("save")}</button>
              </ActionForm>
            </details>
          </li>
        ))}
      </ul>
      <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
        <h2 className="font-semibold">{t("add")}</h2>
        <p className="text-xs text-subtle">{t("addHint")}</p>
        <ActionForm action={saveEmailAccountAction.bind(null, null)} resetOnSuccess className="space-y-3">
          {fields()}
          <button className={btnCls}>{t("addBtn")}</button>
        </ActionForm>
      </section>
    </div>
  );
}
