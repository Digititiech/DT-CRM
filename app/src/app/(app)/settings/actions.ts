"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin/guard";
import { createNumber, refreshStatus, startLinking, unlinkNumber, updateNumber } from "@/lib/admin/numbers";
import { createUser, resetPassword, updateUser, inviteUser } from "@/lib/admin/users";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { DEFAULT_ASSIGNEE_KEY } from "@/lib/inbox/ingest";
import { COMPLAINT_WATCHERS_KEY } from "@/lib/work/defaults";

type Result = { ok: true } | { ok: false; error: string };
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : "error" });
const numberType = (v: FormDataEntryValue | null) => (v === "customer_service" || v === "promotion" ? v : "sales");
const role = (v: FormDataEntryValue | null) => (v === "admin" || v === "manager" ? "admin" : "agent"); // managers are company admins

export async function createNumberAction(f: FormData): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin());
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
    const a = actorOf(await requireAdmin());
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
    const a = actorOf(await requireAdmin());
    const { qrImage, validForSeconds } = await startLinking(a, id);
    return { ok: true, qr: `data:image/png;base64,${qrImage.toString("base64")}`, seconds: validForSeconds };
  } catch (e) {
    return fail(e) as { ok: false; error: string };
  }
}

export async function statusAction(id: string): Promise<string> {
  const a = actorOf(await requireAdmin());
  const st = await refreshStatus(a, id).catch(() => "disconnected");
  revalidatePath("/settings/numbers");
  return st;
}

export async function unlinkAction(id: string): Promise<Result> {
  try {
    await unlinkNumber(actorOf(await requireAdmin()), id);
    revalidatePath("/settings/numbers");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function createUserAction(f: FormData): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin());
    await createUser(a, { name: String(f.get("name")), email: String(f.get("email")), role: role(f.get("role")), password: String(f.get("password") ?? "") || undefined, phone: String(f.get("phone") ?? "") });
    revalidatePath("/settings/users");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function inviteUserAction(id: string): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin());
    await inviteUser(a, id);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function updateUserAction(id: string, f: FormData): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin());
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

export async function saveGeneralAction(f: FormData): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin());
    const v = String(f.get("defaultAssignee") || "");
    const watchers = {
      sales: f.getAll("watch_sales").map(String),
      admin: f.getAll("watch_admin").map(String),
      general: f.getAll("watch_general").map(String),
    };
    await withActor(a, async (tx) => {
      for (const [key, value] of [
        [DEFAULT_ASSIGNEE_KEY, v],
        [COMPLAINT_WATCHERS_KEY, watchers],
      ] as const)
        await tx
          .insert(s.setting)
          .values({ key, value })
          .onConflictDoUpdate({ target: [s.setting.companyId, s.setting.key], set: { value, updatedAt: new Date() } });
    });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Pull this number's chat history from the phone again (next worker pass, within a minute). */
export async function syncHistoryAction(numberId: string): Promise<void> {
  const u = await requireAdmin();
  const { requestHistorySync } = await import("@/lib/inbox/history");
  await requestHistorySync(actorOf(u).companyId, numberId);
  revalidatePath("/settings/numbers");
}
