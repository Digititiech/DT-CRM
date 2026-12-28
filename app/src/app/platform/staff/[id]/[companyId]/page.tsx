import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getPlatformConfig } from "@/lib/platform/config";
import { actorIn, getPerson } from "@/lib/platform/people";
import { released } from "@/lib/platform/rollout";
import type { CompanyFeatures } from "@/lib/permissions/features";
import { ActionForm } from "@/components/action-form";
import { ConfirmDelete } from "@/components/confirm-delete";
import { EmployeeHandover, EmployeeNumbers, employeeData, PermissionForm } from "@/components/employee/sections";
import { btnCls, inputCls } from "@/components/ui-classes";
import { removeSeatAction, seatAction, seatHandoverAction, seatNumbersAction, seatPermissionsAction } from "../../actions";
import { platformAdminOnly } from "../../shared";
import { card } from "../../ui";

/** A person inside one company: role, numbers, permissions, hand-over and removal. */
export default async function Seat({ params }: { params: Promise<{ id: string; companyId: string }> }) {
  const me = await platformAdminOnly();
  const { id, companyId } = await params;
  const p = await getPerson(me, id);
  const seat = p?.seats.find((x) => x.companyId === companyId);
  if (!p || !seat) notFound();
  const t = await getTranslations("platform.staff");
  const u = seat.row;
  const { others, sources, load, nums } = await employeeData(actorIn(me, companyId), u.id);
  const features = released(seat.features as CompanyFeatures, seat.isOperator, (await getPlatformConfig()).rollout);
  const last = p.seats.length === 1 && !p.login.platformRole;
  return (
    <div className="flex max-w-5xl flex-col gap-4 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm"><Link href="/platform/staff" className="text-brand">{t("title")}</Link> › <Link href={`/platform/staff/${p.login.id}`} className="text-brand">{p.login.name}</Link></p>
          <h1 className="mt-1 text-[22px] font-bold">{t("inCompany", { name: p.login.name, company: seat.company })}</h1>
        </div>
        {p.login.id !== me.id && !u.platformRole && (
          <ConfirmDelete action={removeSeatAction.bind(null, u.id, companyId)} label={t(last ? "deleteUser" : "removeFrom")} title={t("removeTitle", { name: u.name, company: seat.company })} body={t(last ? "deleteBody" : "removeBody")} redirectTo="/platform/staff" />
        )}
      </div>
      <section className={`${card} grid gap-3`}>
        <h2 className="font-bold">{t("roleIn")}</h2>
        <ActionForm action={seatAction.bind(null, u.id, companyId)} className="flex flex-wrap items-center gap-3">
          <select name="role" defaultValue={u.role === "agent" ? "agent" : "admin"} className={`${inputCls} !w-56`} aria-label={t("roleIn")}>
            <option value="agent">{t("roles.agent")}</option>
            <option value="admin">{t("roles.admin")}</option>
          </select>
          {u.loginUserId && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={u.active} /> {t("activeHere")}</label>}
          <button className={btnCls}>{t("save")}</button>
        </ActionForm>
      </section>
      <EmployeeNumbers user={u} all={nums.all} mine={nums.mine} action={seatNumbersAction.bind(null, u.id, companyId)} />
      <EmployeeHandover name={u.name} load={load} others={others} action={seatHandoverAction.bind(null, u.id, companyId)} />
      <PermissionForm user={u} sources={sources} features={features} house={seat.isOperator} action={seatPermissionsAction.bind(null, u.id, companyId)} />
    </div>
  );
}
