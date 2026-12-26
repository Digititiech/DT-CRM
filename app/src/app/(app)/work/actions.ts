"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { assertExtra, assertFeature } from "@/lib/guard";
import { mergeFiles, parseFieldForm } from "@/lib/work/form";
import { getWorkItem, moveStage, reassignWorkItem, restoreArchived, setStatus, updateWorkItemData } from "@/lib/work/service";

type Result = { ok: true } | { ok: false; error: string };
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : "error" });
async function actor(extra?: "close" | "reassign") {
  return actorOf(extra ? await assertExtra("work", extra) : await assertFeature("work", "write"));
}

export async function moveAction(id: string, stage: string): Promise<Result> {
  try {
    await moveStage(await actor(), id, stage);
    revalidatePath("/work");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveItemAction(id: string, f: FormData): Promise<Result> {
  try {
    const a = await actor();
    const cur = await getWorkItem(a, id);
    if (!cur) throw new Error("not found");
    const parsed = await parseFieldForm(cur.type.fields, f);
    await updateWorkItemData(a, id, mergeFiles(cur.item.data as Record<string, unknown>, parsed), String(f.get("title") ?? "") || null);
    const stage = String(f.get("stage") ?? "");
    if (stage && stage !== cur.item.stage) await moveStage(a, id, stage);
    revalidatePath(`/work/item/${id}`);
    revalidatePath("/work");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function statusAction(id: string, f: FormData): Promise<Result> {
  try {
    const st = String(f.get("status"));
    const status = st === "won" || st === "lost" || st === "abandoned" ? st : "open";
    const reason = [String(f.get("reasonPick") ?? ""), String(f.get("reason") ?? "")].filter(Boolean).join(" — ");
    await setStatus(await actor("close"), id, status, reason);
    revalidatePath(`/work/item/${id}`);
    revalidatePath("/work");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function reassignAction(id: string, f: FormData): Promise<Result> {
  try {
    await reassignWorkItem(await actor("reassign"), id, String(f.get("assignee") || "") || null, { granted: true });
    revalidatePath(`/work/item/${id}`);
    revalidatePath("/work");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function restoreAction(id: string): Promise<Result> {
  try {
    await restoreArchived(await actor(), id);
    revalidatePath(`/work/item/${id}`);
    revalidatePath("/work");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function noteAction(id: string, f: FormData): Promise<Result> {
  try {
    const { addNote } = await import("@/lib/work/notes");
    await addNote(await actor(), id, String(f.get("body") ?? ""));
    revalidatePath(`/work/item/${id}`);
    revalidatePath("/work");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function closeAction(id: string, status: "won" | "lost" | "abandoned" | "open", reason: string): Promise<Result> {
  try {
    await setStatus(await actor("close"), id, status, reason);
    revalidatePath(`/work/item/${id}`);
    revalidatePath("/work");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** From a board card: pick another employee for the request. */
export async function reassignCardAction(id: string, userId: string | null): Promise<Result> {
  try {
    await reassignWorkItem(await actor("reassign"), id, userId, { granted: true });
    revalidatePath("/work");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** One action on the picked cards; each card is checked as if done by hand. */
export async function bulkCardsAction(target: string[] | { filter: import("@/lib/work/board").BoardQuery }, action: import("@/lib/work/bulk").CardBulkAction): Promise<{ ok: true; done: number; failed: number; errors: string[] } | { ok: false; error: string }> {
  try {
    const { bulkCards, bulkCardsByFilter } = await import("@/lib/work/bulk");
    const need = action.kind === "assign" ? "reassign" : action.kind === "status" ? "close" : undefined;
    const u = need ? await assertExtra("work", need) : await assertFeature("work", "write");
    const r = Array.isArray(target) ? await bulkCards(actorOf(u), target, action, { granted: need === "reassign" }) : await bulkCardsByFilter(actorOf(u), target.filter, action, { granted: need === "reassign" });
    revalidatePath("/work");
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}
