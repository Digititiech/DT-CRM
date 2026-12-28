"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin/guard";
import { EMPLOYEE_FEATURES, PRESETS, HOUSE_PRESETS, type Permissions } from "@/lib/permissions/features";
import { setUserPermissions } from "@/lib/platform/companies";

type Result = { ok: true } | { ok: false; error: string };

/** Reads the matrix form: lvl_<feature> = hidden|read|write, ex_<feature>_<extra> = on. */
export async function savePermissionsAction(userId: string, f: FormData): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin("users"));
    const preset = String(f.get("preset") ?? "");
    let perms: Permissions;
    const all = { ...PRESETS, ...HOUSE_PRESETS };
    if (preset && all[preset]) perms = all[preset];
    else {
      perms = {};
      for (const def of EMPLOYEE_FEATURES) {
        const level = String(f.get(`lvl_${def.key}`) ?? "hidden") as Permissions[string]["level"];
        const extras: Record<string, boolean> = {};
        for (const e of def.extras ?? []) if (f.get(`ex_${def.key}_${e.key}`) === "on") extras[e.key] = true;
        perms[def.key] = Object.keys(extras).length ? { level, extras } : { level };
      }
    }
    await setUserPermissions(a, userId, perms);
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
      { id: me.id, platformRole: me.platformRole, platformPermissions: me.platformPermissions },
      userId,
      { enabled: f.get("enabled") === "on", perms: Object.fromEntries(PLATFORM_PERMS.map((p) => [p, f.get(`p_${p}`) === "on"])) },
    );
    revalidatePath(`/settings/users/${userId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}
