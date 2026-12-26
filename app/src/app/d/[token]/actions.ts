"use server";
import { getLocale } from "next-intl/server";
import { respondByToken } from "@/lib/finance/service";
import { finErr } from "@/lib/finance/errors";

/** The customer answers a quote from its link (no sign-in; the link itself is the key). */
export async function respondAction(token: string, accept: boolean, name: string, reason: string, signature: string | null = null): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    if (!/^[\w-]{20,40}$/.test(token)) throw new Error("not found");
    await respondByToken(token, { accept, name: name.slice(0, 120), reason: reason.slice(0, 500), signature: typeof signature === "string" ? signature.slice(0, 200_001) : null });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error && /expired/.test(e.message) ? "expired" : finErr(e instanceof Error ? e.message : "error", await getLocale()) };
  }
}
