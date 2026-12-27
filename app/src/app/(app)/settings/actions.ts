"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin/guard";
import { createNumber, refreshStatus, startLinking, unlinkNumber, updateNumber } from "@/lib/admin/numbers";
import { createUser, resetPassword, updateUser, inviteUser } from "@/lib/admin/users";
import { withActor } from "@/db/client";

type Result = { ok: true } | { ok: false; error: string };
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : "error" });
const numberType = (v: FormDataEntryValue | null) => (v === "customer_service" || v === "promotion" ? v : "sales");
const role = (v: FormDataEntryValue | null) => (v === "admin" || v === "manager" ? "admin" : "agent"); // managers are company admins

export async function createNumberAction(f: FormData): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin("numbers"));
    await createNumber(a, {
      phone: null,
      label: String(f.get("label")),
      type: numberType(f.get("type")),
      ownerUserId: String(f.get("owner") || "") || null,
      handlers: f.getAll("handlers").map(String).filter(Boolean),
    });
    revalidatePath("/settings/numbers");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function updateNumberAction(id: string, f: FormData): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin("numbers"));
    await updateNumber(a, id, {
      label: String(f.get("label")),
      type: numberType(f.get("type")),
      ownerUserId: String(f.get("owner") || "") || null,
      handlers: f.getAll("handlers").map(String).filter(Boolean),
    });
    revalidatePath("/settings/numbers");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function qrAction(id: string): Promise<{ ok: true; qr: string; seconds: number } | { ok: false; error: string }> {
  try {
    const a = actorOf(await requireAdmin("numbers"));
    const { qrImage, validForSeconds } = await startLinking(a, id);
    return { ok: true, qr: `data:image/png;base64,${qrImage.toString("base64")}`, seconds: validForSeconds };
  } catch (e) {
    return fail(e) as { ok: false; error: string };
  }
}

export async function statusAction(id: string): Promise<string> {
  const a = actorOf(await requireAdmin("numbers"));
  const st = await refreshStatus(a, id).catch(() => "disconnected");
  revalidatePath("/settings/numbers");
  return st;
}

export async function unlinkAction(id: string): Promise<Result> {
  try {
    await unlinkNumber(actorOf(await requireAdmin("numbers")), id);
    revalidatePath("/settings/numbers");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function createUserAction(f: FormData): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin("users"));
    await createUser(a, { name: String(f.get("name")), email: String(f.get("email")), role: role(f.get("role")), password: String(f.get("password") ?? "") || undefined, phone: String(f.get("phone") ?? "") });
    revalidatePath("/settings/users");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function inviteUserAction(id: string): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin("users"));
    await inviteUser(a, id);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function updateUserAction(id: string, f: FormData): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin("users"));
    const pw = String(f.get("password") ?? "");
    await updateUser(a, id, {
      role: role(f.get("role")),
      active: f.get("active") === "on" || !!pw,
      phone: String(f.get("phone") ?? ""),
      ...(f.has("name") ? { name: String(f.get("name")) } : {}),
      ...(f.has("email") ? { email: String(f.get("email")) } : {}),
    });
    if (pw) await resetPassword(a, id, pw);
    revalidatePath("/settings/users");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export type SectionResult = { ok: true } | { ok: false; field: string | null; error: string };

/** Saves one section of the general settings. */
export async function saveSettingsSectionAction(section: string, value: unknown): Promise<SectionResult> {
  try {
    const { saveSection, SECTIONS } = await import("@/lib/settings/company");
    if (!(SECTIONS as readonly string[]).includes(section)) return { ok: false, field: null, error: "unknown section" };
    await saveSection(actorOf(await requireAdmin("company")), section as (typeof SECTIONS)[number], value);
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    const field = e && typeof e === "object" && "field" in e ? ((e as { field: string | null }).field ?? null) : null;
    return { ok: false, field, error: e instanceof Error ? e.message : "error" };
  }
}

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];
/** Company logo: png/jpeg/webp up to 2 MB. Returns the stored path. */
export async function uploadLogoAction(f: FormData): Promise<SectionResult & { path?: string }> {
  try {
    const a = actorOf(await requireAdmin("company"));
    const file = f.get("logo");
    if (!(file instanceof File) || !file.size) return { ok: false, field: "logo", error: "choose an image" };
    if (!LOGO_TYPES.includes(file.type)) return { ok: false, field: "logo", error: "PNG, JPG or WEBP only" };
    if (file.size > 2 * 1024 * 1024) return { ok: false, field: "logo", error: "up to 2 MB" };
    const { saveFile } = await import("@/lib/files/store");
    const { getCompanySettings, saveSection } = await import("@/lib/settings/company");
    const path = await saveFile(Buffer.from(await file.arrayBuffer()), file.type, file.name);
    const cur = await withActor(a, (tx) => getCompanySettings(tx));
    await saveSection(a, "company", { ...cur.company, logo: path });
    revalidatePath("/settings");
    return { ok: true, path };
  } catch (e) {
    return { ok: false, field: "logo", error: e instanceof Error ? e.message : "error" };
  }
}

/** Pull this number's chat history from the phone again (next worker pass, within a minute). */
export async function syncHistoryAction(numberId: string): Promise<void> {
  const u = await requireAdmin("numbers");
  const { requestHistorySync } = await import("@/lib/inbox/history");
  await requestHistorySync(actorOf(u).companyId, numberId);
  revalidatePath("/settings/numbers");
}

/** Hand one employee's customers, requests, tasks and numbers to another. */
export async function reassignAllAction(from: string, f: FormData): Promise<Result> {
  try {
    const { reassignAll } = await import("@/lib/admin/reassign");
    const to = String(f.get("to") || "") || null;
    await reassignAll(actorOf(await requireAdmin("users")), from, to, {
      contacts: f.get("contacts") === "on",
      items: f.get("items") === "on",
      tasks: f.get("tasks") === "on",
      numbers: f.get("numbers") === "on",
    });
    revalidatePath(`/settings/users/${from}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Sends a test email through the company's own mail server to the admin who asks. */
export async function testCompanyMailAction(): Promise<SectionResult> {
  try {
    const u = await requireAdmin("company");
    const { testCompanyMail } = await import("@/lib/mail/mailer");
    await testCompanyMail(u.companyId!, u.email);
    return { ok: true };
  } catch (e) {
    return { ok: false, field: null, error: e instanceof Error ? e.message : "error" };
  }
}

export async function userNumbersAction(userId: string, f: FormData): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin("users"));
    const { setUserNumbers } = await import("@/lib/admin/numbers");
    await setUserNumbers(a, userId, f.getAll("numbers").map(String), String(f.get("defaultNumber") ?? "") || null);
    revalidatePath(`/settings/users/${userId}`);
    revalidatePath("/settings/numbers");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
