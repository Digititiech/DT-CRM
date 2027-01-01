/** The parts of an employee's page, shared by the company's settings and the platform's user pages. */
import { asc, eq, ne } from "drizzle-orm";
import { getLocale, getTranslations } from "next-intl/server";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";
import { workloadOf, type Workload } from "@/lib/admin/reassign";
import { EMPLOYEE_FEATURES, HOUSE_PRESETS, LEVELS, PRESETS, companyHas, type CompanyFeatures, type Permissions } from "@/lib/permissions/features";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { MatrixTools } from "./matrix-tools";

type Result = { ok: true } | { ok: false; error: string };
type Action = (f: FormData) => Promise<Result>;
type User = typeof s.user.$inferSelect;
type NumberRow = { id: string; label: string; phone: string | null; ownerUserId: string | null; status: string };
type Source = { id: string; name: string; perms: Permissions };

/** Colleagues, workload and numbers of one employee, read as `actor` inside that company. */
export async function employeeData(actor: Actor, id: string) {
  const others = await withActor(actor, (tx) =>
    tx.select({ id: s.user.id, name: s.user.name, perms: s.user.permissions, role: s.user.role }).from(s.user).where(ne(s.user.id, id)).orderBy(asc(s.user.name)),
  );
  const load = await workloadOf(actor, id);
  const nums = await withActor(actor, async (tx) => ({
    all: await tx.select({ id: s.whatsappNumber.id, label: s.whatsappNumber.label, phone: s.whatsappNumber.phone, ownerUserId: s.whatsappNumber.ownerUserId, status: s.whatsappNumber.status }).from(s.whatsappNumber).where(ne(s.whatsappNumber.status, "archive")).orderBy(asc(s.whatsappNumber.label)),
    mine: new Set((await tx.select({ id: s.numberHandler.numberId }).from(s.numberHandler).where(eq(s.numberHandler.userId, id))).map((r) => r.id)),
  }));
  const sources: Source[] = others.filter((o) => o.role === "agent").map((o) => ({ id: o.id, name: o.name, perms: (o.perms ?? {}) as Permissions }));
  return { others, sources, load, nums };
}

/** The WhatsApp numbers an employee works on, and the one they send from. */
export async function EmployeeNumbers({ user: u, all, mine, action }: { user: User; all: NumberRow[]; mine: Set<string>; action: Action }) {
  const t = await getTranslations("settings");
  const tn = await getTranslations("settings.userNumbers");
  return (
all.length > 0 && (
        <section className="space-y-3 rounded-[14px] border border-line bg-surface p-4">
          <div>
            <h2 className="text-lg font-semibold">{tn("title")}</h2>
            <p className="text-sm text-muted">{tn("help")}</p>
          </div>
          <ActionForm action={action} className="grid gap-3">
            <ul className="grid gap-2 sm:grid-cols-2">
              {all.map((n) => {
                const owner = n.ownerUserId === u.id;
                return (
                  <li key={n.id} className="flex items-center gap-3 rounded-[10px] border border-line-soft px-3 py-2">
                    <input type="checkbox" name="numbers" value={n.id} id={`n-${n.id}`} defaultChecked={owner || mine.has(n.id)} disabled={owner} />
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
      )
  );
}

/** Moves an employee's work to a colleague. */
export async function EmployeeHandover({ name, load, others, action }: { name: string; load: Workload; others: { id: string; name: string }[]; action: Action }) {
  const tr = await getTranslations("settings.reassign");
  return (
(load.contacts > 0 || load.items > 0 || load.tasks > 0 || load.numbers > 0) && (
        <section className="space-y-3 rounded-[14px] border border-line bg-surface p-4">
          <h2 className="text-lg font-semibold">{tr("title")}</h2>
          <p className="text-sm text-muted">{tr("help", { name })}</p>
          <ActionForm action={action} className="grid gap-3">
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
                {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
            <button className={`${btnCls} justify-self-start`}>{tr("move")}</button>
          </ActionForm>
        </section>
      )
  );
}

/** The permission matrix: every feature hidden / read / write, plus separate extras. */
export async function PermissionForm({ user: u, sources, features, house, action }: { user: User; sources: Source[]; features: CompanyFeatures; house: boolean; action: Action }) {
  const t = await getTranslations("settings");
  const locale = await getLocale();
  const saved = (u.permissions ?? {}) as Permissions;
  // A company admin with nothing saved has everything: show it that way, so saving limits only what is unticked.
  const isAdmin = u.role === "admin";
  const perms: Permissions =
    isAdmin && !Object.keys(saved).length
      ? Object.fromEntries(EMPLOYEE_FEATURES.map((f) => [f.key, { level: "write" as const, extras: Object.fromEntries((f.extras ?? []).map((e) => [e.key, true])) }]))
      : saved;
  const groups = ["communication", "contacts", "work", "admin"] as const;
  const L = (x: { labelAr: string; labelEn: string }) => (locale === "en" ? x.labelEn : x.labelAr);
  return (
    <>
      <div>
        <h2 className="text-lg font-semibold">
          {t("permissions")}: {u.name}
        </h2>
        <p className="text-sm text-muted">{u.role === "agent" ? t("permissionsHelp") : t("adminLimits")}</p>
      </div>
      <ActionForm action={action} className="space-y-4">
        <label className="flex items-center gap-2 text-sm">
          {t("applyPreset")}
          <select name="preset" defaultValue="" className={`${inputCls} !w-48`}>
            {["", ...Object.keys(PRESETS), ...(house ? Object.keys(HOUSE_PRESETS) : [])].map((p) => (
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
            <table className="stack w-full text-sm">
              <tbody>
                {EMPLOYEE_FEATURES.filter((f) => f.group === g).map((f) => {
                  // Staff & permissions always stays with a company admin (no lock-out).
                  const on = companyHas(features, f.key) && !(isAdmin && f.key === "users");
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
        {u.role === "agent" && companyHas(features, "finance") && (
          <label className="grid max-w-md gap-1 rounded-lg border border-line bg-surface p-3 text-sm">
            <span className="font-semibold">{t("maxDiscount")}</span>
            <input name="maxDiscount" type="number" min={0} max={100} step="0.01" dir="ltr" defaultValue={u.maxDiscountPct === null ? "" : Number(u.maxDiscountPct)} className={inputCls} />
            <span className="text-xs text-muted">{t("maxDiscountHelp")}</span>
          </label>
        )}
        <button className={btnCls}>{t("save")}</button>
      </ActionForm>
    </>
  );
}
