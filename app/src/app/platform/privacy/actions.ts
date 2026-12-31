"use server";
import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { canPlatform } from "@/lib/platform/staff";
import { runPrivacyCheck } from "@/lib/privacy/check";

/** Runs the check now. On the platform admin's word only. */
export async function runCheckAction(): Promise<{ ok: true } | { ok: false; error: string }> {
  const u = await getSessionUser();
  if (!u || !canPlatform({ id: u.loginId, platformRole: u.platformRole, platformPermissions: u.platformPermissions }, "staff")) return { ok: false, error: "forbidden" };
  const r = await runPrivacyCheck();
  revalidatePath("/platform/privacy");
  return r ? { ok: true } : { ok: false, error: "الفحص يعمل الآن. حدّث الصفحة بعد قليل." };
}
