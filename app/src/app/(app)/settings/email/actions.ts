"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin/guard";
import { deleteEmailAccount, pollEmailAccount, saveEmailAccount } from "@/lib/email/service";

type Result = { ok: true } | { ok: false; error: string };
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : "error" });
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Add (no id) or update an email account; the servers are tested before saving. */
export async function saveEmailAccountAction(id: string | null, f: FormData): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin("numbers"));
    await saveEmailAccount(a, {
      numberId: id,
      address: str(f, "address"),
      fromName: str(f, "fromName"),
      label: str(f, "label"),
      imapHost: str(f, "imapHost"),
      imapPort: Number(str(f, "imapPort")),
      smtpHost: str(f, "smtpHost"),
      smtpPort: Number(str(f, "smtpPort")),
      username: str(f, "username"),
      pass: String(f.get("pass") ?? ""),
      ownerUserId: str(f, "owner") || null,
      handlers: f.getAll("handlers").map(String).filter(Boolean),
    });
    revalidatePath("/settings/email");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function checkEmailNowAction(id: string): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin("numbers"));
    await pollEmailAccount(a.companyId, id);
    revalidatePath("/settings/email");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteEmailAccountAction(id: string, word: string): Promise<Result> {
  try {
    if (word.trim() !== "حذف") throw new Error("اكتب كلمة «حذف» للتأكيد");
    const a = actorOf(await requireAdmin("numbers"));
    await deleteEmailAccount(a, id);
    revalidatePath("/settings/email");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
