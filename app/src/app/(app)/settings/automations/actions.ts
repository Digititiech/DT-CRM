"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { assertFeature } from "@/lib/guard";
import { setRouting } from "@/lib/settings/company";
import { deleteRule, saveRule, setRuleActive, type RuleInput } from "@/lib/automation/rules";

type Result = { ok: true; id?: string } | { ok: false; error: string };
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : "error" });

export async function saveRuleAction(id: string | null, v: RuleInput): Promise<Result> {
  try {
    const rid = await saveRule(actorOf(await assertFeature("automations", "write")), id, v);
    revalidatePath("/settings/automations");
    return { ok: true, id: rid };
  } catch (e) {
    return fail(e);
  }
}

export async function toggleRuleAction(id: string, active: boolean): Promise<Result> {
  try {
    await setRuleActive(actorOf(await assertFeature("automations", "write")), id, active);
    revalidatePath("/settings/automations");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteRuleAction(id: string): Promise<Result> {
  try {
    await deleteRule(actorOf(await assertFeature("automations", "write")), id);
    revalidatePath("/settings/automations");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Adds the rebuilt GoHighLevel processes as switched-off rules (admin only). */
export async function installStarterAction(): Promise<void> {
  const { installStarterPack } = await import("@/lib/automation/starter");
  await installStarterPack(actorOf(await assertFeature("automations", "write")));
  revalidatePath("/settings/automations");
  revalidatePath("/settings/templates");
  revalidatePath("/settings/forms");
}

export async function setRoutingAction(which: "byNumber" | "follow", on: boolean): Promise<Result> {
  try {
    await setRouting(actorOf(await assertFeature("automations", "write")), which, on);
    revalidatePath("/settings/automations");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
