"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin/guard";
import { maxDiscountFromForm, permissionsFromForm } from "@/lib/permissions/form";
import { setUserPermissions } from "@/lib/platform/companies";

type Result = { ok: true } | { ok: false; error: string };

export async function savePermissionsAction(userId: string, f: FormData): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin("users"));
    await setUserPermissions(a, userId, permissionsFromForm(f), undefined, { maxDiscount: maxDiscountFromForm(f) });
    revalidatePath(`/settings/users/${userId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

/** Platform-console access for an employee of the platform's own CRM (platform admin only). */
export async function houseAccessAction(userId: string, f: FormData): Promise<Result> {
  try {
    const { getSessionUser } = await import("@/lib/auth");
    const me = await getSessionUser();
    if (!me?.companyIsOperator || !me.platformRole) throw new Error("forbidden");
    const { setHouseConsoleAccess, PLATFORM_PERMS } = await import("@/lib/platform/staff");
    await setHouseConsoleAccess(
      { id: me.loginId, platformRole: me.platformRole, platformPermissions: me.platformPermissions },
      userId,
      { enabled: f.get("enabled") === "on", perms: Object.fromEntries(PLATFORM_PERMS.map((p) => [p, f.get(`p_${p}`) === "on"])) },
    );
    revalidatePath(`/settings/users/${userId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}
