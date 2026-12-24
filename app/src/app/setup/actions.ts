"use server";
import { createFirstPlatformAdmin, SetupError } from "@/lib/setup";

export async function setupAction(_: unknown, form: FormData): Promise<{ ok: boolean; error?: string }> {
  try {
    await createFirstPlatformAdmin({
      code: String(form.get("code") ?? ""),
      name: String(form.get("name") ?? ""),
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof SetupError ? e.message : "failed" };
  }
}
