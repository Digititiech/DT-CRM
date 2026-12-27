"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin/guard";
import { saveType, setTypeActive, reorderTypes, type TypeInput } from "@/lib/work/types-admin";

export type TypeResult = { ok: true; key: string } | { ok: false; field: string | null; error: string };

export async function saveTypeAction(key: string | null, v: TypeInput): Promise<TypeResult> {
  try {
    const k = await saveType(actorOf(await requireAdmin("pipelines_setup")), key, v);
    revalidatePath("/settings/types");
    revalidatePath("/work");
    return { ok: true, key: k };
  } catch (e) {
    const field = e && typeof e === "object" && "field" in e ? ((e as { field: string | null }).field ?? null) : null;
    return { ok: false, field, error: e instanceof Error ? e.message : "error" };
  }
}

export async function setTypeActiveAction(key: string, active: boolean) {
  await setTypeActive(actorOf(await requireAdmin("pipelines_setup")), key, active);
  revalidatePath("/settings/types");
  revalidatePath("/work");
}

export async function moveTypeAction(keys: string[]) {
  await reorderTypes(actorOf(await requireAdmin("pipelines_setup")), keys);
  revalidatePath("/settings/types");
  revalidatePath("/work");
}
