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
