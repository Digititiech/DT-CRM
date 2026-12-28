import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ne } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { getSessionUser } from "@/lib/auth";
import { PRESETS } from "@/lib/permissions/features";
import { canPlatform, PLATFORM_PERMS, type PlatformActor } from "@/lib/platform/staff";

/** These pages are the platform admin's only. */
export async function platformAdminOnly(): Promise<PlatformActor> {
  const u = await getSessionUser();
  const me = { id: u?.loginId ?? "", platformRole: u?.platformRole, platformPermissions: u?.platformPermissions };
  if (!canPlatform(me, "staff")) redirect("/platform");
  return me;
}

/** Companies someone can be put in: not the demo account, not deleted ones. */
export const companyChoices = async () =>
  (await getDb().select({ id: s.company.id, name: s.company.name, demo: s.company.isDemo }).from(s.company).where(ne(s.company.status, "archived")).orderBy(s.company.name)).filter((c) => !c.demo).map(({ id, name }) => ({ id, name }));

export async function assignLabels() {
  const t = await getTranslations("platform.staff");
  const ts = await getTranslations("settings");
  return {
    labels: { company: t("company"), choose: t("chooseCompany"), role: t("roleIn"), agent: t("roles.agent"), admin: t("roles.admin"), preset: t("preset"), more: t("moreCompanies"), remove: t("removeRow") },
    presets: Object.keys(PRESETS).map((id) => ({ id, name: ts(`presets.${id}`) })),
  };
}

export async function PlatformPerms({ current }: { current: Record<string, boolean> }) {
  const t = await getTranslations("platform.staff");
  return (
    <div className="grid gap-1.5 sm:grid-cols-2">
      {PLATFORM_PERMS.filter((p) => p !== "staff" && p !== "mail").map((p) => (
        <label key={p} className="flex min-h-8 items-center gap-2 text-sm">
          <input type="checkbox" name={`p_${p}`} defaultChecked={p === "companies.view" || !!current[p]} disabled={p === "companies.view"} />
          {t(`perm.${p.replace(".", "_")}`)}
        </label>
      ))}
    </div>
  );
}
