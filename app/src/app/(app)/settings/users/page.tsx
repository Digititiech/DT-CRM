import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { actorOf, requireUser } from "@/lib/auth";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { ActionForm, btnCls, inputCls } from "@/components/action-form";
import { createUserAction, updateUserAction } from "../actions";

export default async function Users() {
  const u = (await requireUser());
  const t = await getTranslations("settings");
  const users = await withActor(actorOf(u), (tx) => tx.select().from(s.user).orderBy(s.user.name));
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
          <input name="password" type="password" required minLength={10} dir="ltr" autoComplete="new-password" placeholder={t("password")} className={inputCls} />
          <button className={btnCls}>{t("addUser")}</button>
        </ActionForm>
      </section>
    </div>
  );
}
