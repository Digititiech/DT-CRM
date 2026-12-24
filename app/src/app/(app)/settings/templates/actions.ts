"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actorOf, requireUser } from "@/lib/auth";
import { deleteTemplate, saveTemplate } from "@/lib/templates/service";

type Result = { ok: true } | { ok: false; error: string };

export async function saveTemplateAction(id: string | null, f: FormData): Promise<Result> {
  try {
    const u = await requireUser();
    await saveTemplate(actorOf(u), id, {
      name: String(f.get("name") ?? ""),
      category: String(f.get("category") ?? ""),
      bodyAr: String(f.get("bodyAr") ?? ""),
      bodyEn: String(f.get("bodyEn") ?? ""),
    });
    revalidatePath("/settings/templates");
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
  redirect("/settings/templates");
}

export async function deleteTemplateAction(id: string) {
  const u = await requireUser();
  await deleteTemplate(actorOf(u), id);
  revalidatePath("/settings/templates");
  redirect("/settings/templates");
}
