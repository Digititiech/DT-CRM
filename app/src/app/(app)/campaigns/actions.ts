"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { assertFeature } from "@/lib/guard";
import { createCampaign, previewAudience, previewCampaign, setCampaignStatus } from "@/lib/campaigns/service";
import { saveFile } from "@/lib/files/store";
import type { CampaignAudience } from "@/db/schema";

const writer = async () => {
  const u = await assertFeature("campaigns", "write");
  if (u.role === "agent") throw new Error("not allowed");
  return actorOf(u);
};

/** What WhatsApp takes: photos, short videos and documents. */
const MEDIA: Record<string, number> = {
  "image/jpeg": 5, "image/png": 5, "image/webp": 5,
  "video/mp4": 16, "video/3gpp": 16,
  "application/pdf": 20,
};

export async function previewAction(a: CampaignAudience): Promise<number> {
  return previewAudience(await writer(), a);
}

export async function previewMessageAction(v: { audience: CampaignAudience; bodyAr: string; bodyEn: string }) {
  return previewCampaign(await writer(), v);
}

/** The builder posts FormData: the fields as JSON in "data", the photo/video/PDF in "media". */
export async function createCampaignAction(f: FormData): Promise<{ ok: true; total: number } | { ok: false; error: string }> {
  try {
    const actor = await writer();
    const v = JSON.parse(String(f.get("data") ?? "{}")) as { name: string; templateId: string | null; numberId: string; audience: CampaignAudience; startAt: string | null; bodyAr: string; bodyEn: string; draft: boolean; keepTemplateMedia?: boolean };
    let attachment: { path: string; mime: string; name: string } | null = null;
    const file = f.get("media");
    if (file instanceof File && file.size > 0) {
      const max = MEDIA[file.type];
      if (!max) return { ok: false, error: "media type" };
      if (file.size > max * 1024 * 1024) return { ok: false, error: `media size ${max}` };
      attachment = { path: await saveFile(Buffer.from(await file.arrayBuffer()), file.type, file.name), mime: file.type, name: file.name };
    }
    const r = await createCampaign(actor, { ...v, attachment, startAt: v.startAt ? new Date(v.startAt) : null });
    revalidatePath("/campaigns");
    return { ok: true, total: r.total };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

export async function campaignStatusAction(id: string, to: "running" | "paused" | "cancelled") {
  await setCampaignStatus(await writer(), id, to);
  revalidatePath("/campaigns");
}
