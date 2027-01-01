import { EMPLOYEE_FEATURES, HOUSE_PRESETS, PRESETS, type Permissions } from "./features";

/** Reads the matrix form: a preset, or lvl_<feature> = hidden|read|write and ex_<feature>_<extra> = on. */
export function permissionsFromForm(f: FormData): Permissions {
  const all = { ...PRESETS, ...HOUSE_PRESETS };
  const preset = String(f.get("preset") ?? "");
  if (preset && all[preset]) return all[preset];
  const perms: Permissions = {};
  for (const def of EMPLOYEE_FEATURES) {
    const level = String(f.get(`lvl_${def.key}`) ?? "hidden") as Permissions[string]["level"];
    const extras: Record<string, boolean> = {};
    for (const e of def.extras ?? []) if (f.get(`ex_${def.key}_${e.key}`) === "on") extras[e.key] = true;
    perms[def.key] = Object.keys(extras).length ? { level, extras } : { level };
  }
  return perms;
}

/** The employee's own discount cap typed beside the matrix; empty = the company's general cap. */
export function maxDiscountFromForm(f: FormData): number | null | undefined {
  if (!f.has("maxDiscount")) return undefined;
  const v = String(f.get("maxDiscount")).trim();
  return v === "" ? null : Number(v);
}
