"use server";
import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { savePlatformSection, type ConfigSection } from "@/lib/platform/config";

export async function saveConfigAction(section: ConfigSection, value: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const u = await getSessionUser();
    if (!u?.platformRole) throw new Error("forbidden");
    await savePlatformSection(u, section, value);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** Platform logo: PNG, JPG or WEBP up to 1 MB (no SVG: it can carry scripts). */
export async function uploadPlatformLogoAction(f: FormData): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  try {
    const u = await getSessionUser();
    if (u?.platformRole !== "admin") throw new Error("forbidden");
    const file = f.get("logo");
    if (!(file instanceof File) || !file.size) return { ok: false, error: "choose" };
    if (!LOGO_TYPES.includes(file.type)) return { ok: false, error: "type" };
    if (file.size > 1024 * 1024) return { ok: false, error: "size" };
    const { saveFile } = await import("@/lib/files/store");
    const path = await saveFile(Buffer.from(await file.arrayBuffer()), file.type, file.name);
    await savePlatformSection(u, "brand", { logo: path });
    revalidatePath("/", "layout");
    return { ok: true, path };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

export async function removePlatformLogoAction(): Promise<{ ok: true } | { ok: false; error: string }> {
  return saveConfigAction("brand", { logo: null });
}
