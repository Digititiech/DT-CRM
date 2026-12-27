"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin/guard";
import { saveContactFields, createTag, renameTag, deleteTag } from "@/lib/contacts/fields-admin";
import type { TypeInput } from "@/lib/work/types-admin";

type R = { ok: true } | { ok: false; field: string | null; error: string };
const fail = (e: unknown): R => ({ ok: false, field: e && typeof e === "object" && "field" in e ? ((e as { field: string | null }).field ?? null) : null, error: e instanceof Error ? e.message : "error" });

export async function saveContactFieldsAction(fields: TypeInput["fields"]): Promise<R> {
  try {
    await saveContactFields(actorOf(await requireAdmin("pipelines_setup")), fields);
    revalidatePath("/settings/fields");
    revalidatePath("/contacts");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function createTagAction(f: FormData) {
  await createTag(actorOf(await requireAdmin("pipelines_setup")), String(f.get("name") ?? ""));
  revalidatePath("/settings/fields");
}
export async function renameTagAction(id: string, f: FormData) {
  await renameTag(actorOf(await requireAdmin("pipelines_setup")), id, String(f.get("name") ?? ""));
  revalidatePath("/settings/fields");
}
export async function deleteTagAction(id: string) {
  await deleteTag(actorOf(await requireAdmin("pipelines_setup")), id);
  revalidatePath("/settings/fields");
}
