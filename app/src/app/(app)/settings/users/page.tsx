import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { actorOf, requireUser } from "@/lib/auth";
import { inArray } from "drizzle-orm";
import { getDb, withActor } from "@/db/client";
import * as s from "@/db/schema";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { createUserAction, inviteUserAction, updateUserAction } from "../actions";

export default async function Users() {
  const u = (await requireUser());
  const t = await getTranslations("settings");
  const users = await withActor(actorOf(u), (tx) => tx.select().from(s.user).orderBy(s.user.name));
  const withLogin = new Set(
    (await getDb().select({ id: s.account.userId }).from(s.account).where(inArray(s.account.userId, users.map((x) => x.id).concat("-")))).map((r) => r.id),
  );
  const roles = ["agent", "manager", "admin"] as const;
  return (
    <div className="space-y-8">
      <ul className="space-y-3">
        {users.map((x) => (
          <li key={x.id} className="rounded-lg border border-line bg-surface p-4">
            <div className="mb-2 flex items-center gap-2 font-semibold">
              <span className="flex-1">
                {x.name} <span className="text-sm font-normal text-muted" dir="ltr">{x.email}</span>
              </span>
              {!withLogin.has(x.id) && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-normal text-amber-800">{t("noLogin")}</span>}
              {!x.active && <span className="rounded bg-gray-100 px-2 py-0.5 text-xs font-normal text-gray-600">{t("inactive")}</span>}
              {x.id !== u.id && (
                <ActionForm action={inviteUserAction.bind(null, x.id)}>
                  <button className="rounded-md border border-line px-2.5 py-1 text-xs font-normal hover:bg-background">{t("sendInvite")}</button>
                </ActionForm>
              )}
              <Link href={`/settings/users/${x.id}`} className="text-sm font-normal text-brand underline">{t("permissions")}</Link>
            </div>
            <ActionForm action={updateUserAction.bind(null, x.id)} className="flex flex-wrap items-center gap-2">
              <select name="role" defaultValue={x.role} className={`${inputCls} w-36`}>
                {roles.map((r) => (
                  <option key={r} value={r}>{t(`roles.${r}`)}</option>
                ))}
              </select>
              <input name="phone" dir="ltr" defaultValue={x.phone ?? ""} placeholder={t("userPhone")} className={`${inputCls} w-48`} />
              <input name="password" type="password" dir="ltr" autoComplete="new-password" placeholder={t("resetPassword")} className={`${inputCls} w-48`} />
              <label className="flex items-center gap-1 text-sm">
                <input type="checkbox" name="active" defaultChecked={x.active} disabled={x.id === u.id} /> {t("active")}
              </label>
              {x.id === u.id && <input type="hidden" name="active" value="on" />}
              <button className={btnCls}>{t("save")}</button>
            </ActionForm>
          </li>
        ))}
      </ul>
      <section className="max-w-md rounded-lg border border-line bg-surface p-4">
        <h2 className="mb-3 font-semibold">{t("addUser")}</h2>
        <ActionForm action={createUserAction} resetOnSuccess className="grid gap-2">
          <input name="name" required placeholder={t("name")} className={inputCls} />
          <input name="email" type="email" required dir="ltr" placeholder={t("email")} className={inputCls} />
          <input name="phone" dir="ltr" placeholder={t("userPhone")} className={inputCls} />
          <select name="role" defaultValue="agent" className={inputCls}>
            {roles.map((r) => (
              <option key={r} value={r}>{t(`roles.${r}`)}</option>
            ))}
          </select>
          <input name="password" type="password" minLength={10} dir="ltr" autoComplete="new-password" placeholder={t("passwordOptional")} className={inputCls} />
          <p className="text-xs text-subtle">{t("inviteHelp")}</p>
          <button className={btnCls}>{t("addUser")}</button>
        </ActionForm>
      </section>
    </div>
  );
}
