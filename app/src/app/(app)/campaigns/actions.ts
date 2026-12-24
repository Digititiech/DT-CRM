"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { assertFeature } from "@/lib/guard";
import { createCampaign, previewAudience, setCampaignStatus } from "@/lib/campaigns/service";
import type { CampaignAudience } from "@/db/schema";

const writer = async () => {
  const u = await assertFeature("campaigns", "write");
  if (u.role === "agent") throw new Error("not allowed");
  return actorOf(u);
};

export async function previewAction(a: CampaignAudience): Promise<number> {
  return previewAudience(await writer(), a);
}

export async function createCampaignAction(v: { name: string; templateId: string; numberId: string; audience: CampaignAudience; startAt: string | null }): Promise<{ ok: true; total: number } | { ok: false; error: string }> {
  try {
    const r = await createCampaign(await writer(), { ...v, startAt: v.startAt ? new Date(v.startAt) : null });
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
