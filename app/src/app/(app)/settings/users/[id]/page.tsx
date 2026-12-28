import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { actorOf, requireUser } from "@/lib/auth";
import { getDb, withActor } from "@/db/client";
import * as s from "@/db/schema";
import { PLATFORM_PERMS } from "@/lib/platform/staff";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { houseAccessAction, savePermissionsAction } from "../../permissions-actions";
import { updateUserAction, reassignAllAction, userNumbersAction } from "../../actions";
import { EmployeeHandover, EmployeeNumbers, PermissionForm, employeeData } from "@/components/employee/sections";
import { ConfirmDelete } from "@/components/confirm-delete";
import { deleteEmployeeConfirmed } from "../../../delete-actions";
import { PhoneInput } from "@/components/phone-input";

/** The permission matrix: every feature, hidden / read / write, plus separate extras. */
export default async function UserPermissions({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireUser();
  const t = await getTranslations("settings");
  const [u] = await withActor(actorOf(me), (tx) => tx.select().from(s.user).where(eq(s.user.id, id)));
  if (!u) notFound();
  const { others, sources, load, nums } = await employeeData(actorOf(me), id);
  // Works elsewhere on the platform too: their email and password are not this company's to change.
  const shared = !!(u.loginUserId || u.platformRole);
  const [login] = u.loginUserId ? await getDb().select({ platformRole: s.user.platformRole, platformPermissions: s.user.platformPermissions }).from(s.user).where(eq(s.user.id, u.loginUserId)) : [u];
  const roles = ["agent", "admin"] as const;
  const tt = await getTranslations("settings.team");
  const tps = await getTranslations("platform.staff");
  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-[14px] border border-line bg-surface p-4">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 text-lg font-semibold">{u.name} · <span className="text-sm font-normal text-muted" dir="ltr">{u.email}</span></h2>
          {u.id !== me.id && <ConfirmDelete action={deleteEmployeeConfirmed.bind(null, u.id)} title={tt("deleteTitle", { name: u.name })} body={tt("deleteBody")} redirectTo="/settings/users" />}
        </div>
        <p className="text-sm font-semibold">{tt("editTitle")}</p>
        {shared && <p className="rounded-lg bg-background px-3 py-2 text-sm text-muted">{tt("sharedAccount")}</p>}
        <ActionForm action={updateUserAction.bind(null, u.id)} className="grid gap-2 sm:grid-cols-2">
          <select name="role" defaultValue={u.role} className={inputCls} aria-label={tt("cols.role")}>
            {roles.map((r) => (
              <option key={r} value={r}>{t(`roles.${r}`)}</option>
            ))}
          </select>
          <input name="name" required defaultValue={u.name} placeholder={t("userName")} aria-label={t("userName")} className={inputCls} />
          {!shared && <input name="email" type="email" required dir="ltr" defaultValue={u.email} placeholder={t("userEmail")} aria-label={t("userEmail")} className={inputCls} />}
          <PhoneInput name="phone" defaultValue={u.phone ?? ""} label={t("userPhone")} />
          {!shared && <input name="password" type="password" dir="ltr" autoComplete="new-password" placeholder={t("resetPassword")} className={inputCls} />}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="active" defaultChecked={u.active} disabled={u.id === me.id} /> {t("active")}
          </label>
          {u.id === me.id && <input type="hidden" name="active" value="on" />}
          <button className={`${btnCls} sm:col-span-2 sm:justify-self-start`}>{t("save")}</button>
        </ActionForm>
      </section>
      <EmployeeNumbers user={u} all={nums.all} mine={nums.mine} action={userNumbersAction.bind(null, u.id)} />
      {me.companyIsOperator && me.platformRole === "admin" && u.id !== me.id && login.platformRole !== "admin" && (
        <section className="space-y-3 rounded-[14px] border border-gray-800/30 bg-gray-50 p-4">
          <div>
            <h2 className="text-lg font-semibold">{tt("console.title")}</h2>
            <p className="text-sm text-muted">{tt("console.help")}</p>
          </div>
          <ActionForm action={houseAccessAction.bind(null, u.id)} className="grid gap-3">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" name="enabled" defaultChecked={login.platformRole === "staff"} /> {tt("console.enable")}
            </label>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {PLATFORM_PERMS.filter((p) => p !== "staff" && p !== "mail").map((p) => (
                <label key={p} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name={`p_${p}`} defaultChecked={p === "companies.view" || !!(login.platformPermissions as Record<string, boolean> | null)?.[p]} disabled={p === "companies.view"} />
                  {tps(`perm.${p.replace(".", "_")}`)}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted">{tt("console.note")}</p>
            <button className={`${btnCls} justify-self-start`}>{t("save")}</button>
          </ActionForm>
        </section>
      )}
      <EmployeeHandover name={u.name} load={load} others={others} action={reassignAllAction.bind(null, u.id)} />
      <PermissionForm user={u} sources={sources} features={me.companyFeatures} house={me.companyIsOperator} action={savePermissionsAction.bind(null, u.id)} />
    </div>
  );
}
