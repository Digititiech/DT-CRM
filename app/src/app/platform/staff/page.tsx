import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { canPlatform, listStaff, PLATFORM_PERMS } from "@/lib/platform/staff";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { inviteStaffAction, updateStaffAction } from "../actions";

/** Platform team: who can do what in the console. */
export default async function Staff() {
  const u = (await getSessionUser())!;
  const me = { id: u.id, platformRole: u.platformRole, platformPermissions: u.platformPermissions };
  if (!canPlatform(me, "staff")) redirect("/platform");
  const t = await getTranslations("platform.staff");
  const people = await listStaff(me);
  const grantable = PLATFORM_PERMS.filter((p) => p !== "staff" && p !== "mail");
  const perms = (prefix: string, current: Record<string, boolean>, disabled = false) => (
    <div className="grid gap-1.5 sm:grid-cols-2">
      {grantable.map((p) => (
        <label key={p} className="flex items-center gap-2 text-sm">
          <input type="checkbox" name={`p_${p}`} defaultChecked={p === "companies.view" || !!current[p]} disabled={disabled || p === "companies.view"} />
          {t(`perm.${p.replace(".", "_")}`)}
        </label>
      ))}
    </div>
  );
  return (
    <div className="flex max-w-5xl flex-col gap-4 px-4 py-6 md:px-8">
      <div>
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="text-sm text-muted">{t("help")}</p>
      </div>
      <ul className="flex flex-col gap-3">
        {people.map((p) => (
          <li key={p.id} className="rounded-[14px] border border-line bg-surface">
            <details>
              <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-4 py-3">
                <span className="flex-1 font-semibold">{p.name} <span className="text-sm font-normal text-muted" dir="ltr">{p.email}</span></span>
                <span className="rounded-md bg-line-soft px-2 py-0.5 text-xs">{p.role === "admin" ? t("admin") : t("staffRole")}</span>
                {!p.active && <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs text-amber-900">{t("inactive")}</span>}
                {p.inHouse && <span className="rounded-md bg-teal-100 px-2 py-0.5 text-xs text-teal-900">{t("inHouse")}</span>}
              </summary>
              <ActionForm action={updateStaffAction.bind(null, p.id)} className="grid gap-3 border-t border-line px-4 py-4">
                <fieldset className="flex gap-4 text-sm">
                  <legend className="sr-only">{t("role")}</legend>
                  <label className="flex items-center gap-1.5"><input type="radio" name="role" value="staff" defaultChecked={p.role === "staff"} />{t("staffRole")}</label>
                  <label className="flex items-center gap-1.5"><input type="radio" name="role" value="admin" defaultChecked={p.role === "admin"} />{t("admin")}</label>
                </fieldset>
                {perms(p.id, (p.perms ?? {}) as Record<string, boolean>)}
                <p className="text-xs text-muted">{t("adminNote")}</p>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={p.active} disabled={p.id === u.id} />{t("active")}</label>
                {p.id === u.id && <input type="hidden" name="active" value="on" />}
                <button className={`${btnCls} justify-self-start`}>{t("save")}</button>
              </ActionForm>
            </details>
          </li>
        ))}
      </ul>
      <section className="rounded-[14px] border border-line bg-surface p-5">
        <h2 className="mb-1 font-bold">{t("invite")}</h2>
        <p className="mb-3 text-sm text-muted">{t("inviteHelp")}</p>
        <ActionForm action={inviteStaffAction} resetOnSuccess className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">{t("name")}<input name="name" required className={inputCls} /></label>
            <label className="grid gap-1 text-sm">{t("email")}<input name="email" type="email" required dir="ltr" className={inputCls} /></label>
          </div>
          <fieldset className="flex gap-4 text-sm">
            <legend className="sr-only">{t("role")}</legend>
            <label className="flex items-center gap-1.5"><input type="radio" name="role" value="staff" defaultChecked />{t("staffRole")}</label>
            <label className="flex items-center gap-1.5"><input type="radio" name="role" value="admin" />{t("admin")}</label>
          </fieldset>
          {perms("new", {})}
          <button className={`${btnCls} justify-self-start`}>{t("send")}</button>
        </ActionForm>
      </section>
    </div>
  );
}
