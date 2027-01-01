"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { assertFeature } from "@/lib/guard";
import { addToDraft, createCampaign, launchSummary, previewAudience, previewCampaign, sendCampaignTest, setCampaignStatus, updateDraft } from "@/lib/campaigns/service";
import { loadFile } from "@/lib/files/store";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { eq } from "drizzle-orm";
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

/** The figures of the last confirmation before a launch. */
export async function launchSummaryAction(v: Parameters<typeof launchSummary>[1]) {
  return launchSummary(await writer(), v);
}

/** The builder posts FormData: the fields as JSON in "data", the photo/video/PDF in "media". */
export async function createCampaignAction(f: FormData): Promise<{ ok: true; total: number; id: string } | { ok: false; error: string }> {
  try {
    const actor = await writer();
    const v = JSON.parse(String(f.get("data") ?? "{}")) as { name: string; templateId: string | null; numberId: string | null; expected?: number; sendFrom?: "number" | "owner"; ownerNumbers?: string[]; ownerOnly?: boolean; audience: CampaignAudience; startAt: string | null; bodyAr: string; bodyEn: string; draft: boolean; keepTemplateMedia?: boolean };
    let attachment: { path: string; mime: string; name: string } | null = null;
    const file = f.get("media");
    if (file instanceof File && file.size > 0) {
      const max = MEDIA[file.type];
      if (!max) return { ok: false, error: "media type" };
      if (file.size > max * 1024 * 1024) return { ok: false, error: `media size ${max}` };
      attachment = { path: await saveFile(Buffer.from(await file.arrayBuffer()), file.type, file.name), mime: file.type, name: file.name };
    }
    const r = await createCampaign(actor, { ...v, expected: v.draft ? undefined : (v.expected ?? -1), attachment, startAt: v.startAt ? new Date(v.startAt) : null });
    revalidatePath("/campaigns");
    return { ok: true, total: r.total, id: r.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

/** "Send me a test": the same message, filled for the preview's customer, to one phone. */
export async function testSendAction(f: FormData): Promise<{ ok: true; phone: string } | { ok: false; error: string }> {
  try {
    const actor = await writer();
    const v = JSON.parse(String(f.get("data") ?? "{}")) as { numberId: string; phone: string; audience: CampaignAudience; bodyAr: string; bodyEn: string; lang: "ar" | "en"; templateId: string | null; keepTemplateMedia?: boolean; draftId?: string | null; keepMedia?: boolean };
    let file: { data: Buffer; mime: string; name: string } | null = null;
    const up = f.get("media");
    if (up instanceof File && up.size > 0) {
      const max = MEDIA[up.type];
      if (!max) return { ok: false, error: "media type" };
      if (up.size > max * 1024 * 1024) return { ok: false, error: `media size ${max}` };
      file = { data: Buffer.from(await up.arrayBuffer()), mime: up.type, name: up.name };
    } else if (v.keepTemplateMedia && v.templateId) {
      const [t] = await withActor(actor, (tx) => tx.select().from(s.messageTemplate).where(eq(s.messageTemplate.id, v.templateId!)));
      if (t?.attachmentPath) file = { data: await loadFile(t.attachmentPath), mime: t.attachmentMime ?? "application/octet-stream", name: t.attachmentName ?? "file" };
    } else if (v.keepMedia && v.draftId) {
      // A saved draft's own file: the test carries it too, exactly as customers will get it.
      const [c] = await withActor(actor, (tx) => tx.select().from(s.campaign).where(eq(s.campaign.id, v.draftId!)));
      if (c?.attachmentPath) file = { data: await loadFile(c.attachmentPath), mime: c.attachmentMime ?? "application/octet-stream", name: c.attachmentName ?? "file" };
    }
    const r = await sendCampaignTest(actor, { ...v, file });
    return { ok: true, phone: r.phone };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

/** Saves a draft's changes; `launch` starts it too. */
export async function updateDraftAction(id: string, launch: boolean, f: FormData): Promise<{ ok: true; total: number; id: string } | { ok: false; error: string }> {
  try {
    const actor = await writer();
    const v = JSON.parse(String(f.get("data") ?? "{}")) as { name: string; templateId: string | null; numberId: string | null; expected?: number; sendFrom?: "number" | "owner"; ownerNumbers?: string[]; ownerOnly?: boolean; audience: CampaignAudience; startAt: string | null; bodyAr: string; bodyEn: string; keepTemplateMedia?: boolean; schedule?: import("@/db/schema").CampaignSchedule };
    let attachment: { path: string; mime: string; name: string } | null = null;
    const file = f.get("media");
    if (file instanceof File && file.size > 0) {
      const max = MEDIA[file.type];
      if (!max) return { ok: false, error: "media type" };
      if (file.size > max * 1024 * 1024) return { ok: false, error: `media size ${max}` };
      attachment = { path: await saveFile(Buffer.from(await file.arrayBuffer()), file.type, file.name), mime: file.type, name: file.name };
    }
    const r = await updateDraft(actor, id, { ...v, expected: launch ? (v.expected ?? -1) : undefined, attachment, keepMedia: f.get("keepMedia") === "1", launch, startAt: v.startAt ? new Date(v.startAt) : null });
    revalidatePath("/campaigns");
    return { ok: true, total: r.total, id: r.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

/** "Add to a saved campaign" on the customers page. */
export async function addToDraftAction(id: string, contactIds: string[] | { query: string }): Promise<{ ok: true; added: number; total: number } | { ok: false; error: string }> {
  try {
    const r = await addToDraft(await writer(), id, contactIds);
    revalidatePath("/campaigns");
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

export async function campaignStatusAction(id: string, to: "running" | "paused" | "cancelled") {
  await setCampaignStatus(await writer(), id, to);
  revalidatePath("/campaigns");
}
