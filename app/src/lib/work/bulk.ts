import { and, eq, inArray, isNull } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";
import { deleteWorkItem } from "@/lib/delete/service";
import { moveStage, reassignWorkItem, restoreArchived, setStatus } from "./service";

export type CardBulkAction =
  | { kind: "assign"; userId: string | null }
  | { kind: "stage"; stage: string }
  | { kind: "status"; status: "open" | "won" | "lost" | "abandoned"; reason?: string }
  | { kind: "archive" }
  | { kind: "unarchive" }
  | { kind: "delete"; word: string };

/**
 * One action on many picked cards (at most 500). Each card goes through the
 * same checks as doing it by hand (rules, reasons, permissions); the result
 * counts what changed and what was refused.
 */
export async function bulkCards(actor: Actor, ids: string[], action: CardBulkAction, opts: { granted?: boolean } = {}) {
  const list = [...new Set(ids)].slice(0, 500);
  let done = 0, failed = 0;
  const errors = new Set<string>();
  if (action.kind === "archive") {
    const r = await withActor(actor, (tx) =>
      tx.update(s.workItem).set({ archivedAt: new Date() }).where(and(inArray(s.workItem.id, list), isNull(s.workItem.archivedAt))).returning({ id: s.workItem.id }),
    );
    return { done: r.length, failed: list.length - r.length, errors: [] };
  }
  for (const id of list) {
    try {
      if (action.kind === "assign") await reassignWorkItem(actor, id, action.userId, opts);
      else if (action.kind === "stage") await moveStage(actor, id, action.stage);
      else if (action.kind === "status") await setStatus(actor, id, action.status, action.reason);
      else if (action.kind === "unarchive") await restoreArchived(actor, id);
      else if (action.kind === "delete") await deleteWorkItem(actor, id, action.word);
      done++;
    } catch (e) {
      failed++;
      errors.add(e instanceof Error ? e.message : "error");
    }
  }
  if (done && actor.kind === "user")
    await withActor(actor, (tx) => tx.insert(s.auditLog).values({ actorUserId: actor.userId, entity: "work_item", entityId: "bulk", action: `bulk.${action.kind}`, data: { done, failed } }));
  return { done, failed, errors: [...errors].slice(0, 3) };
}

/** Cards for the CSV export: picked ones, or every card matching the filters. */
export async function exportCards(actor: Actor, typeKey: string, ids: string[] | null, where: (typeId: string) => import("drizzle-orm").SQL[]) {
  return withActor(actor, async (tx) => {
    const [type] = await tx.select().from(s.workItemType).where(eq(s.workItemType.key, typeKey));
    if (!type) throw new Error("unknown type");
    const conds = ids ? [eq(s.workItem.typeId, type.id), inArray(s.workItem.id, ids.slice(0, 5000))] : where(type.id);
    const rows = await tx
      .select({
        ref: s.workItem.ref,
        title: s.workItem.title,
        stage: s.workItem.stage,
        status: s.workItem.status,
        reason: s.workItem.statusReason,
        data: s.workItem.data,
        assignee: s.user.name,
        createdAt: s.workItem.createdAt,
        lastActivityAt: s.workItem.lastActivityAt,
        contactName: s.contact.name,
        contactPhone: s.contact.phone,
      })
      .from(s.workItem)
      .innerJoin(s.contact, eq(s.contact.id, s.workItem.contactId))
      .leftJoin(s.user, eq(s.user.id, s.workItem.assigneeUserId))
      .where(and(...conds))
      .orderBy(s.workItem.ref)
      .limit(20000);
    return { type, rows };
  });
}
