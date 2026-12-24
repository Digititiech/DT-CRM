"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actorOf, requireUser } from "@/lib/auth";
import { deleteTemplate, saveTemplate } from "@/lib/templates/service";
import { saveFile } from "@/lib/files/store";

type Result = { ok: true } | { ok: false; error: string };
const ATTACH_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export async function saveTemplateAction(id: string | null, f: FormData): Promise<Result> {
  try {
    const u = await requireUser();
    let attachment: { path: string; mime: string; name: string } | null | undefined = f.get("removeAttachment") === "on" ? null : undefined;
    const file = f.get("attachment");
    if (file instanceof File && file.size > 0) {
      if (!ATTACH_TYPES.includes(file.type)) return { ok: false, error: "attach an image (JPG, PNG, WEBP) or a PDF" };
      if (file.size > 10 * 1024 * 1024) return { ok: false, error: "attachment up to 10 MB" };
      attachment = { path: await saveFile(Buffer.from(await file.arrayBuffer()), file.type, file.name), mime: file.type, name: file.name };
    }
    await saveTemplate(actorOf(u), id, {
      name: String(f.get("name") ?? ""),
      category: String(f.get("category") ?? ""),
      bodyAr: String(f.get("bodyAr") ?? ""),
      bodyEn: String(f.get("bodyEn") ?? ""),
      attachment,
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
