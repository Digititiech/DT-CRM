"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin/guard";
import { FEATURES, PRESETS, type Permissions } from "@/lib/permissions/features";
import { setUserPermissions } from "@/lib/platform/companies";

type Result = { ok: true } | { ok: false; error: string };

/** Reads the matrix form: lvl_<feature> = hidden|read|write, ex_<feature>_<extra> = on. */
export async function savePermissionsAction(userId: string, f: FormData): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin());
    const preset = String(f.get("preset") ?? "");
    let perms: Permissions;
    if (preset && PRESETS[preset]) perms = PRESETS[preset];
    else {
      perms = {};
      for (const def of FEATURES) {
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
