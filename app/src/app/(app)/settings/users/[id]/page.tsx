import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf, requireUser } from "@/lib/auth";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { FEATURES, PRESETS, companyHas, LEVELS, type Permissions } from "@/lib/permissions/features";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { savePermissionsAction } from "../../permissions-actions";

/** The permission matrix: every feature, hidden / read / write, plus separate extras. */
export default async function UserPermissions({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireUser();
  const t = await getTranslations("settings");
  const locale = await getLocale();
  const [u] = await withActor(actorOf(me), (tx) => tx.select().from(s.user).where(eq(s.user.id, id)));
  if (!u) notFound();
  const perms = (u.permissions ?? {}) as Permissions;
  const groups = ["communication", "contacts", "work", "admin"] as const;
  const L = (x: { labelAr: string; labelEn: string }) => (locale === "en" ? x.labelEn : x.labelAr);
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">
          {t("permissions")}: {u.name}
        </h2>
        <p className="text-sm text-muted">{u.role === "agent" ? t("permissionsHelp") : t("fullAccess")}</p>
      </div>
      <ActionForm action={savePermissionsAction.bind(null, u.id)} className="space-y-4">
        <label className="flex items-center gap-2 text-sm">
          {t("applyPreset")}
          <select name="preset" defaultValue="" className={`${inputCls} w-48`}>
            {["", ...Object.keys(PRESETS)].map((p) => (
              <option key={p} value={p}>{t(`presets.${p}`)}</option>
            ))}
          </select>
        </label>
        {groups.map((g) => (
          <fieldset key={g} className="rounded-lg border border-line bg-surface">
            <legend className="px-3 text-sm font-semibold text-brand">{t(`groups.${g}`)}</legend>
            <table className="w-full text-sm">
              <tbody>
                {FEATURES.filter((f) => f.group === g).map((f) => {
                  const on = companyHas(me.companyFeatures, f.key);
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
                              <input type="checkbox" name={`ex_${f.key}_${e.key}`} defaultChecked={perms[f.key]?.extras?.[e.key] === true} disabled={!on} />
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
