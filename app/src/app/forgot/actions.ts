"use server";
import { requestReset } from "@/lib/mail/password-links";

/** Always answers the same way, so the page doesn't reveal which emails have accounts. */
export async function forgotAction(_: unknown, f: FormData): Promise<{ ok: boolean }> {
  await requestReset(String(f.get("email") ?? "")).catch(() => null);
  return { ok: true };
}
