"use server";
import { useLink } from "@/lib/mail/password-links";

const known = ["link expired or already used", "password must be at least 10 characters", "mismatch"];

export async function setPasswordAction(token: string, _: unknown, f: FormData): Promise<{ ok: boolean; error?: string }> {
  const password = String(f.get("password") ?? "");
  if (password !== String(f.get("confirm") ?? "")) return { ok: false, error: "mismatch" };
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks -- server function named useLink, not a hook
    await useLink(token, password);
    return { ok: true };
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    return { ok: false, error: known.includes(m) ? m : "failed" };
  }
}
