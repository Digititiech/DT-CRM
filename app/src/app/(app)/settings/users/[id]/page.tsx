import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf, requireUser } from "@/lib/auth";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { EMPLOYEE_FEATURES, PRESETS, HOUSE_PRESETS, companyHas, LEVELS, type Permissions } from "@/lib/permissions/features";
import { PLATFORM_PERMS } from "@/lib/platform/staff";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { houseAccessAction, savePermissionsAction } from "../../permissions-actions";
import { updateUserAction, reassignAllAction, userNumbersAction } from "../../actions";
import { workloadOf } from "@/lib/admin/reassign";
import { MatrixTools } from "./matrix-tools";
import { asc, ne } from "drizzle-orm";
import { ConfirmDelete } from "@/components/confirm-delete";
import { deleteEmployeeConfirmed } from "../../../delete-actions";
import { PhoneInput } from "@/components/phone-input";

/** The permission matrix: every feature, hidden / read / write, plus separate extras. */
export default async function UserPermissions({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireUser();
  const t = await getTranslations("settings");
  const locale = await getLocale();
  const [u] = await withActor(actorOf(me), (tx) => tx.select().from(s.user).where(eq(s.user.id, id)));
  if (!u) notFound();
  const others = await withActor(actorOf(me), (tx) =>
    tx.select({ id: s.user.id, name: s.user.name, perms: s.user.permissions, role: s.user.role }).from(s.user).where(ne(s.user.id, id)).orderBy(asc(s.user.name)),
  );
  const load = await workloadOf(actorOf(me), id);
  const nums = await withActor(actorOf(me), async (tx) => ({
    all: await tx.select({ id: s.whatsappNumber.id, label: s.whatsappNumber.label, phone: s.whatsappNumber.phone, ownerUserId: s.whatsappNumber.ownerUserId, status: s.whatsappNumber.status }).from(s.whatsappNumber).where(ne(s.whatsappNumber.status, "archive")).orderBy(asc(s.whatsappNumber.label)),
    mine: new Set((await tx.select({ id: s.numberHandler.numberId }).from(s.numberHandler).where(eq(s.numberHandler.userId, id))).map((r) => r.id)),
  }));
  const tn = await getTranslations("settings.userNumbers");
  const tr = await getTranslations("settings.reassign");
  const sources = others.filter((o) => o.role === "agent").map((o) => ({ id: o.id, name: o.name, perms: (o.perms ?? {}) as Permissions }));
  const saved = (u.permissions ?? {}) as Permissions;
  // A company admin with nothing saved has everything: show it that way, so saving limits only what is unticked.
  const isAdmin = u.role === "admin";
  const perms: Permissions =
    isAdmin && !Object.keys(saved).length
      ? Object.fromEntries(EMPLOYEE_FEATURES.map((f) => [f.key, { level: "write" as const, extras: Object.fromEntries((f.extras ?? []).map((e) => [e.key, true])) }]))
      : saved;
  const groups = ["communication", "contacts", "work", "admin"] as const;
  const L = (x: { labelAr: string; labelEn: string }) => (locale === "en" ? x.labelEn : x.labelAr);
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
        <ActionForm action={updateUserAction.bind(null, u.id)} className="grid gap-2 sm:grid-cols-2">
          <select name="role" defaultValue={u.role} className={inputCls} aria-label={tt("cols.role")}>
            {roles.map((r) => (
              <option key={r} value={r}>{t(`roles.${r}`)}</option>
            ))}
          </select>
          <input name="name" required defaultValue={u.name} placeholder={t("userName")} aria-label={t("userName")} className={inputCls} />
          <input name="email" type="email" required dir="ltr" defaultValue={u.email} placeholder={t("userEmail")} aria-label={t("userEmail")} className={inputCls} />
          <PhoneInput name="phone" defaultValue={u.phone ?? ""} label={t("userPhone")} />
          <input name="password" type="password" dir="ltr" autoComplete="new-password" placeholder={t("resetPassword")} className={inputCls} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="active" defaultChecked={u.active} disabled={u.id === me.id} /> {t("active")}
          </label>
          {u.id === me.id && <input type="hidden" name="active" value="on" />}
          <button className={`${btnCls} sm:col-span-2 sm:justify-self-start`}>{t("save")}</button>
        </ActionForm>
      </section>
      {nums.all.length > 0 && (
        <section className="space-y-3 rounded-[14px] border border-line bg-surface p-4">
          <div>
            <h2 className="text-lg font-semibold">{tn("title")}</h2>
            <p className="text-sm text-muted">{tn("help")}</p>
          </div>
          <ActionForm action={userNumbersAction.bind(null, u.id)} className="grid gap-3">
            <ul className="grid gap-2 sm:grid-cols-2">
              {nums.all.map((n) => {
                const owner = n.ownerUserId === u.id;
                return (
                  <li key={n.id} className="flex items-center gap-3 rounded-[10px] border border-line-soft px-3 py-2">
                    <input type="checkbox" name="numbers" value={n.id} id={`n-${n.id}`} defaultChecked={owner || nums.mine.has(n.id)} disabled={owner} />
                    {owner && <input type="hidden" name="numbers" value={n.id} />}
                    <label htmlFor={`n-${n.id}`} className="flex flex-1 flex-col text-sm">
                      <span className="font-medium">{n.label}{owner ? ` · ${tn("owner")}` : ""}</span>
                      {n.phone && <bdi dir="ltr" className="text-xs text-subtle">+{n.phone}</bdi>}
                    </label>
                    <label className="flex items-center gap-1.5 text-xs text-muted">
                      <input type="radio" name="defaultNumber" value={n.id} defaultChecked={u.defaultNumberId === n.id} />
                      {tn("default")}
                    </label>
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-subtle">{tn("note")}</p>
            <button className={`${btnCls} justify-self-start`}>{t("save")}</button>
          </ActionForm>
        </section>
      )}
      {me.companyIsOperator && me.platformRole === "admin" && u.id !== me.id && u.platformRole !== "admin" && (
        <section className="space-y-3 rounded-[14px] border border-gray-800/30 bg-gray-50 p-4">
          <div>
            <h2 className="text-lg font-semibold">{tt("console.title")}</h2>
            <p className="text-sm text-muted">{tt("console.help")}</p>
          </div>
          <ActionForm action={houseAccessAction.bind(null, u.id)} className="grid gap-3">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" name="enabled" defaultChecked={u.platformRole === "staff"} /> {tt("console.enable")}
            </label>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {PLATFORM_PERMS.filter((p) => p !== "staff" && p !== "mail").map((p) => (
                <label key={p} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name={`p_${p}`} defaultChecked={p === "companies.view" || !!(u.platformPermissions as Record<string, boolean> | null)?.[p]} disabled={p === "companies.view"} />
                  {tps(`perm.${p.replace(".", "_")}`)}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted">{tt("console.note")}</p>
            <button className={`${btnCls} justify-self-start`}>{t("save")}</button>
          </ActionForm>
        </section>
      )}
      {(load.contacts > 0 || load.items > 0 || load.tasks > 0 || load.numbers > 0) && (
        <section className="space-y-3 rounded-[14px] border border-line bg-surface p-4">
          <h2 className="text-lg font-semibold">{tr("title")}</h2>
          <p className="text-sm text-muted">{tr("help", { name: u.name })}</p>
          <ActionForm action={reassignAllAction.bind(null, u.id)} className="grid gap-3">
            <div className="flex flex-wrap gap-4 text-sm">
              {(["contacts", "items", "tasks", "numbers"] as const).map((k) =>
                load[k] > 0 ? (
                  <label key={k} className="flex items-center gap-1.5">
                    <input type="checkbox" name={k} defaultChecked />
                    {tr(k, { n: load[k] })}
                  </label>
                ) : null,
              )}
            </div>
            <label className="grid max-w-sm gap-1 text-sm">
              <span className="font-semibold">{tr("to")}</span>
              <select name="to" defaultValue="" className={inputCls}>
                <option value="">{tr("queue")}</option>
                {others.filter((o) => o.id !== u.id).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
            <button className={`${btnCls} justify-self-start`}>{tr("move")}</button>
          </ActionForm>
        </section>
      )}
      <div>
        <h2 className="text-lg font-semibold">
          {t("permissions")}: {u.name}
        </h2>
        <p className="text-sm text-muted">{u.role === "agent" ? t("permissionsHelp") : t("adminLimits")}</p>
      </div>
      <ActionForm action={savePermissionsAction.bind(null, u.id)} className="space-y-4">
        <label className="flex items-center gap-2 text-sm">
          {t("applyPreset")}
          <select name="preset" defaultValue="" className={`${inputCls} !w-48`}>
            {["", ...Object.keys(PRESETS), ...(me.companyIsOperator ? Object.keys(HOUSE_PRESETS) : [])].map((p) => (
              <option key={p} value={p}>{t(`presets.${p}`)}</option>
            ))}
          </select>
        </label>
        <MatrixTools
          sources={sources}
          text={{ all: t("matrix.all"), readAll: t("matrix.readAll"), none: t("matrix.none"), copyFrom: t("matrix.copyFrom"), choose: t("matrix.choose"), copy: t("matrix.copy"), applied: t("matrix.applied") }}
        />
        {groups.map((g) => (
          <fieldset key={g} className="rounded-lg border border-line bg-surface">
            <legend className="px-3 text-sm font-semibold text-brand">{t(`groups.${g}`)}</legend>
            <table className="w-full text-sm">
              <tbody>
                {EMPLOYEE_FEATURES.filter((f) => f.group === g).map((f) => {
                  // Staff & permissions always stays with a company admin (no lock-out).
                  const on = companyHas(me.companyFeatures, f.key) && !(isAdmin && f.key === "users");
                  const cur = perms[f.key]?.level ?? "hidden";
                  return (
                    <tr key={f.key} className={`border-t border-line ${on ? "" : "opacity-50"}`}>
                      <td className="w-1/3 px-3 py-2 font-medium">
                        {L(f)}
                        {!on && <span className="ms-2 text-xs text-muted">({t("notInPlan")})</span>}
                      </td>
                      <td className="px-3 py-2">
                        <div role="radiogroup" aria-label={L(f)} className="inline-flex gap-3">
                          {LEVELS.map((lv) => (
                            <label key={lv} className="flex items-center gap-1">
                              <input type="radio" name={`lvl_${f.key}`} value={lv} defaultChecked={cur === lv} disabled={!on} />
                              {t(`levels.${lv}`)}
                            </label>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-3">
                          {(f.extras ?? []).map((e) => (
                            <label key={e.key} className="flex items-center gap-1">
                              <input type="checkbox" name={`ex_${f.key}_${e.key}`} data-feature={f.key} data-extra={e.key} defaultChecked={perms[f.key]?.extras?.[e.key] === true} disabled={!on} />
                              {L(e)}
                            </label>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </fieldset>
        ))}
        <button className={btnCls}>{t("save")}</button>
      </ActionForm>
    </div>
  );
}
