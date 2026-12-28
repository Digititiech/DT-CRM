"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { updateUser } from "@/lib/admin/users";
import { reassignAll } from "@/lib/admin/reassign";
import { setUserNumbers } from "@/lib/admin/numbers";
import { deleteEmployee } from "@/lib/delete/service";
import { permissionsFromForm } from "@/lib/permissions/form";
import { setUserPermissions } from "@/lib/platform/companies";
import * as people from "@/lib/platform/people";
import { PLATFORM_PERMS, type PlatformActor } from "@/lib/platform/staff";

type Result = { ok: true } | { ok: false; error: string };
const AR: Record<string, string> = {
  forbidden: "هذه الصفحة لمدير المنصة فقط.",
  "name required": "اكتب الاسم.",
  "invalid email": "البريد غير صحيح.",
  "user not found": "المستخدم غير موجود.",
  "this email already has an account": "هذا البريد مستخدم في حساب آخر.",
  "password must be at least 10 characters": "كلمة المرور 10 أحرف على الأقل.",
  "email is not set up yet": "بريد المنصة غير مُعد. اضبطه من إعدادات المنصة، أو ضع كلمة مرور مباشرة.",
  "the email could not be sent": "تعذّر إرسال البريد. راجع إعدادات بريد المنصة.",
  "set a password, or ask the platform admin to set up email so an invite can be sent": "بريد المنصة غير مُعد، فضع كلمة مرور.",
  "type the word to confirm": "اكتب كلمة التأكيد.",
  "choose another employee": "اختر موظفاً آخر.",
};

async function me(): Promise<PlatformActor> {
  const u = await getSessionUser();
  if (!u?.platformRole) throw new Error("forbidden");
  return { id: u.loginId, platformRole: u.platformRole, platformPermissions: u.platformPermissions };
}
async function run(fn: (by: PlatformActor) => Promise<unknown>): Promise<Result> {
  try {
    await fn(await me());
    revalidatePath("/platform/staff", "layout");
    return { ok: true };
  } catch (e) {
    const m = e instanceof Error ? e.message : "error";
    return { ok: false, error: AR[m] ?? m };
  }
}
const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const perms = (f: FormData) => Object.fromEntries(PLATFORM_PERMS.map((k) => [k, f.get(`p_${k}`) === "on"]));
const role = (v: unknown) => (v === "admin" ? ("admin" as const) : ("agent" as const));

/** company_0, role_0, preset_0, company_1 … */
function assignments(f: FormData): people.Assignment[] {
  return [...f.keys()].filter((k) => /^company_\d+$/.test(k)).flatMap((k) => {
    const n = k.slice(8);
    return str(f, k) ? [{ companyId: str(f, k), role: role(f.get(`role_${n}`)), preset: str(f, `preset_${n}`) || undefined }] : [];
  });
}

export async function createPersonAction(f: FormData): Promise<Result> {
  let id = "";
  const r = await run(async (by) => {
    const p = str(f, "platform");
    id = await people.createPerson(by, {
      name: str(f, "name"), email: str(f, "email"), phone: str(f, "phone"), password: str(f, "password") || undefined,
      platform: p === "admin" || p === "staff" ? { role: p, perms: perms(f) } : undefined,
      companies: assignments(f),
    });
  });
  if (r.ok) redirect(`/platform/staff/${id}?new=1`);
  return r;
}
export async function updatePersonAction(id: string, f: FormData) {
  return run((by) => people.updatePerson(by, id, { name: str(f, "name"), email: str(f, "email"), phone: str(f, "phone"), active: f.get("active") === "on" }));
}
export async function passwordAction(id: string, f: FormData) {
  return run((by) => people.resetPersonPassword(by, id, str(f, "password")));
}
export async function sendLinkAction(id: string) {
  return run((by) => people.sendPersonLink(by, id));
}
export async function signOutAction(id: string) {
  return run((by) => people.signOutPerson(by, id));
}
export async function clearTwoFactorAction(id: string) {
  return run((by) => people.clearTwoFactor(by, id));
}
export async function platformAccessAction(id: string, f: FormData) {
  const r = str(f, "role");
  return run((by) => people.setPlatformAccess(by, id, { role: r === "admin" || r === "staff" ? r : "none", perms: perms(f) }));
}
export async function assignAction(id: string, f: FormData) {
  return run(async (by) => {
    const [a] = assignments(f);
    if (!a) throw new Error("اختر الشركة.");
    await people.assignCompany(by, id, a);
  });
}

/* ---------- One company of the person: the same services the company's own admin uses ---------- */

const seat = async (by: PlatformActor, userId: string, companyId: string) => {
  const x = (await people.getPerson(by, userId))?.seats.find((s) => s.companyId === companyId);
  if (!x) throw new Error("user not found");
  return { actor: people.actorIn(by, companyId), row: x.row };
};
export async function seatAction(userId: string, companyId: string, f: FormData) {
  return run(async (by) => {
    const { actor, row } = await seat(by, userId, companyId);
    // Name, phone and email belong to the person, not to one company.
    await updateUser(actor, row.id, { role: role(f.get("role")), active: row.loginUserId ? f.get("active") === "on" : row.active, phone: row.phone ?? "" });
  });
}
export async function seatPermissionsAction(userId: string, companyId: string, f: FormData) {
  return run(async (by) => {
    const { actor, row } = await seat(by, userId, companyId);
    await setUserPermissions(actor, row.id, permissionsFromForm(f));
  });
}
export async function seatNumbersAction(userId: string, companyId: string, f: FormData) {
  return run(async (by) => {
    const { actor, row } = await seat(by, userId, companyId);
    await setUserNumbers(actor, row.id, f.getAll("numbers").map(String), str(f, "defaultNumber") || null);
  });
}
export async function seatHandoverAction(userId: string, companyId: string, f: FormData) {
  return run(async (by) => {
    const { actor, row } = await seat(by, userId, companyId);
    await reassignAll(actor, row.id, str(f, "to") || null, { contacts: f.get("contacts") === "on", items: f.get("items") === "on", tasks: f.get("tasks") === "on", numbers: f.get("numbers") === "on" });
  });
}
/** Out of this company. Someone with no other company or platform role is deleted with it. */
export async function removeSeatAction(userId: string, companyId: string, word: string) {
  return run(async (by) => {
    const { actor, row } = await seat(by, userId, companyId);
    await deleteEmployee(actor, row.id, word);
  });
}
