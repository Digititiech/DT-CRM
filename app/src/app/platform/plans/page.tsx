import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requirePlatform } from "@/lib/guard";
import { getPlans, PLAN_CURRENCIES, PLAN_KEYS } from "@/lib/platform/plans";
import { getPlatformConfig } from "@/lib/platform/config";
import { canPlatform } from "@/lib/platform/staff";
import { FEATURES } from "@/lib/permissions/features";
import { ActionForm } from "@/components/action-form";
import { btnCls } from "@/components/ui-classes";
import { savePlansAction } from "../actions";

/** The package matrix: every feature × basic / pro / full, plus limits. */
export default async function Plans() {
  const u = await requirePlatform("plans");
  const me = { id: u.loginId, platformRole: u.platformRole, platformPermissions: u.platformPermissions };
  if (!canPlatform(me, "plans")) redirect("/platform");
  const t = await getTranslations("platform.plans");
  const locale = await getLocale();
  const [plans, cfg] = await Promise.all([getPlans(), getPlatformConfig()]);
  const num = "h-9 w-24 rounded-lg border border-line bg-surface px-2 text-center text-sm tabular-nums outline-none focus:border-brand";
  return (
    <div className="flex max-w-5xl flex-col gap-4 px-4 py-6 md:px-8">
      <div>
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="text-sm text-muted">{t("help")}</p>
      </div>
      <ActionForm action={savePlansAction} className="flex flex-col gap-4">
        {me.platformRole === "admin" && (
          <label className="flex flex-col gap-1.5 rounded-[14px] border border-line bg-surface p-4">
            <span className="font-semibold">{t("rollout")}</span>
            <span className="text-sm text-muted">{t("rolloutHelp")}</span>
            <select name="rollout_flows" defaultValue={cfg.rollout.flows} className="h-10 max-w-md rounded-lg border border-line bg-surface px-3 text-sm">
              <option value="house">{t("rollout_house")}</option>
              <option value="plans">{t("rollout_plans")}</option>
            </select>
          </label>
        )}
        <div className="overflow-x-auto rounded-[14px] border border-line bg-surface">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-line">
                <th className="px-4 py-3 text-start font-semibold">{t("feature")}</th>
                {PLAN_KEYS.map((k) => (
                  <th key={k} className="px-3 py-3 text-center font-semibold">
                    <input name={`${k}_nameAr`} defaultValue={plans[k].nameAr} aria-label={t("nameAr", { plan: k })} className="w-28 rounded-lg border border-transparent bg-transparent px-1 text-center font-bold hover:border-line focus:border-brand" />
                    <input type="hidden" name={`${k}_nameEn`} defaultValue={plans[k].nameEn} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b-2 border-line bg-brand-soft/40">
                <td className="px-4 py-2.5">
                  <div className="font-semibold">{t("billing")}</div>
                  <div className="text-xs text-muted">{t("billingHelp")}</div>
                </td>
                {PLAN_KEYS.map((k) => (
                  <td key={k} className="px-3 py-2.5 text-center">
                    <select name={`${k}_billing`} defaultValue={plans[k].billing} aria-label={`${plans[k].nameAr}: ${t("billing")}`} className="h-9 rounded-lg border border-line bg-surface px-2 text-xs">
                      <option value="paid">{t("billing_paid")}</option>
                      <option value="free">{t("billing_free")}</option>
                    </select>
                  </td>
                ))}
              </tr>
              {FEATURES.map((f) => (
                <tr key={f.key} className="border-t border-line-soft">
                  <td className={`py-2 pe-4 ${f.partOf ? "ps-9 text-muted" : "ps-4"}`}>{locale === "en" ? f.labelEn : f.labelAr}</td>
                  {PLAN_KEYS.map((k) => (
                    <td key={k} className="px-3 py-2 text-center">
                      <input type="checkbox" name={`${k}_f_${f.key}`} defaultChecked={plans[k].features.includes(f.key)} aria-label={`${plans[k].nameAr}: ${f.labelAr}`} className="h-4 w-4 accent-[var(--brand)]" />
                    </td>
                  ))}
                </tr>
              ))}
              {([["users", "users"], ["numbers", "numbers"], ["storage", "storageGb"]] as const).map(([field, key]) => (
                <tr key={field} className="border-t-2 border-line bg-line-soft/40">
                  <td className="px-4 py-2.5 font-semibold">{t(`limit_${field}`)}</td>
                  {PLAN_KEYS.map((k) => (
                    <td key={k} className="px-3 py-2.5 text-center">
                      <input name={`${k}_${field}`} type="number" min={0} defaultValue={plans[k].limits[key] ?? ""} placeholder="∞" aria-label={`${plans[k].nameAr}: ${t(`limit_${field}`)}`} className={num} />
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="border-t-2 border-line bg-brand-soft/40">
                <td className="px-4 py-2.5">
                  <div className="font-semibold">{t("prices")}</div>
                  <div className="text-xs text-muted">{t("pricesHelp")}</div>
                </td>
                <td colSpan={PLAN_KEYS.length} className="px-3 py-2.5 text-start">
                  <label className="inline-flex items-center gap-2 text-xs">
                    {t("currency")}
                    <select name="currency" defaultValue={plans.full.pricing.currency} className="h-9 rounded-lg border border-line bg-surface px-2 text-xs">
                      {PLAN_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                </td>
              </tr>
              {(["monthly", "yearly", "extraNumber", "extraUser"] as const).map((x) => (
                <tr key={x} className="border-t border-line-soft">
                  <td className="px-4 py-2">{t(`price_${x}`)}</td>
                  {PLAN_KEYS.map((k) => (
                    <td key={k} className="px-3 py-2 text-center">
                      <input name={`${k}_${x}`} type="number" min={0} step="any" defaultValue={plans[k].pricing[x] ?? ""} aria-label={`${plans[k].nameAr}: ${t(`price_${x}`)}`} className={num} />
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="border-t-2 border-line bg-amber-50">
                <td className="px-4 py-2.5">
                  <div className="font-semibold">{t("offer")}</div>
                  <div className="text-xs text-muted">{t("offerHelp")}</div>
                </td>
                {PLAN_KEYS.map((k) => (
                  <td key={k} className="px-3 py-2.5 text-center">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold">
                      <input type="checkbox" name={`${k}_offerOn`} defaultChecked={plans[k].pricing.offer.on} className="h-4 w-4 accent-[var(--brand)]" />
                      {t("offerOn")}
                    </label>
                  </td>
                ))}
              </tr>
              {([["offerLabel", "label", "text"], ["offerMonthly", "monthly", "number"], ["offerYearly", "yearly", "number"], ["offerEnds", "endsOn", "date"]] as const).map(([field, key, type]) => (
                <tr key={field} className="border-t border-line-soft">
                  <td className="px-4 py-2">{t(field)}</td>
                  {PLAN_KEYS.map((k) => (
                    <td key={k} className="px-3 py-2 text-center">
                      <input name={`${k}_${field}`} type={type} min={type === "number" ? 0 : undefined} step={type === "number" ? "any" : undefined} maxLength={type === "text" ? 80 : undefined} defaultValue={plans[k].pricing.offer[key] ?? ""} aria-label={`${plans[k].nameAr}: ${t(field)}`} className={num.replace("w-24", type === "number" ? "w-24" : "w-32")} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted">{t("note")}</p>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="applyNow" defaultChecked className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
          <span><span className="font-semibold">{t("applyNow")}</span><span className="block text-xs text-muted">{t("applyNowHelp")}</span></span>
        </label>
        <button className={`${btnCls} self-start`}>{t("save")}</button>
      </ActionForm>
    </div>
  );
}
