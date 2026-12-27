"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin/guard";
import { hideSetup } from "@/lib/getting-started";

export async function hideSetupAction() {
  await hideSetup(actorOf(await requireAdmin()));
  revalidatePath("/");
}
