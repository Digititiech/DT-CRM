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

/**
 * The same actions on every card matching the board's filters ("pick all N"),
 * set-based so thousands finish at once. Close rules (reasons) are checked
 * once for the workflow. Automations are not run for these mass changes, so a
 * clean-up never sends thousands of messages; one audit entry records it.
 */
export async function bulkCardsByFilter(actor: Actor, q: import("./board").BoardQuery, action: CardBulkAction, opts: { granted?: boolean } = {}) {
  const { boardWhere } = await import("./board");
  const { checkCloseReason } = await import("./service");
  const { sql, ne } = await import("drizzle-orm");
  const uid = actor.kind === "user" ? actor.userId : null;
  const privileged = actor.kind === "system" || actor.role === "admin" || actor.role === "manager";
  const run = (fn: (tx: Parameters<Parameters<typeof withActor>[1]>[0], ids: import("drizzle-orm").SQL) => Promise<number>) =>
    withActor(actor, async (tx) => {
      const [type] = await tx.select().from(s.workItemType).where(eq(s.workItemType.key, q.typeKey));
      if (!type) throw new Error("unknown type");
      const ids = sql`(SELECT w.id FROM (${tx.select({ id: s.workItem.id }).from(s.workItem).innerJoin(s.contact, eq(s.contact.id, s.workItem.contactId)).where(and(...boardWhere(actor, type.id, q)))}) w)`;
      const n = await fn(tx, ids);
      await tx.insert(s.auditLog).values({ actorUserId: uid, entity: "work_item", entityId: "bulk", action: `bulk.${action.kind}`, data: { type: q.typeKey, n, filter: { ...q } } });
      return n;
    });
  const now = new Date();
  if (action.kind === "delete") {
    const { assertConfirmed } = await import("@/lib/delete/service");
    assertConfirmed(action.word);
    if (actor.kind === "user" && actor.role !== "admin") throw new Error("only a company admin can delete");
    let done = 0;
    for (let round = 0; round < 500; round++) {
      const n = await run(async (tx, ids) => (await tx.execute(sql`DELETE FROM work_item WHERE id IN (SELECT id FROM ${ids} x LIMIT 200)`) as { rowCount?: number }).rowCount ?? 0);
      if (!n) break;
      done += n;
    }
    return { done, failed: 0, errors: [] };
  }
  const done = await run(async (tx, ids) => {
    const where = sql`${s.workItem.id} IN ${ids}`;
    const [type] = await tx.select().from(s.workItemType).where(eq(s.workItemType.key, q.typeKey));
    if (action.kind === "assign") {
      if (!privileged && !opts.granted) throw new Error("only managers reassign");
      if (action.userId) {
        const [u] = await tx.select({ id: s.user.id }).from(s.user).where(and(eq(s.user.id, action.userId), eq(s.user.active, true)));
        if (!u) throw new Error("employee not found or inactive");
      }
      return (await tx.update(s.workItem).set({ assigneeUserId: action.userId, lastActivityAt: now, updatedAt: now }).where(where).returning({ id: s.workItem.id })).length;
    }
    if (action.kind === "stage") {
      if (!(type.stages as { key: string }[]).some((x) => x.key === action.stage)) throw new Error("unknown stage");
      return (await tx.update(s.workItem).set({ stage: action.stage, lastActivityAt: now, updatedAt: now }).where(and(where, eq(s.workItem.status, "open"))).returning({ id: s.workItem.id })).length;
    }
    if (action.kind === "status") {
      const r = checkCloseReason(type as never, action.status, action.reason);
      return (
        await tx
          .update(s.workItem)
          .set({ status: action.status, statusReason: action.status === "open" ? null : r, closedAt: action.status === "open" ? null : now, lastActivityAt: now, updatedAt: now })
          .where(and(where, ne(s.workItem.status, action.status)))
          .returning({ id: s.workItem.id })
      ).length;
    }
    if (action.kind === "archive") return (await tx.update(s.workItem).set({ archivedAt: now }).where(and(where, isNull(s.workItem.archivedAt))).returning({ id: s.workItem.id })).length;
    if (action.kind === "unarchive") return (await tx.update(s.workItem).set({ archivedAt: null, lastActivityAt: now }).where(where).returning({ id: s.workItem.id })).length;
    return 0;
  });
  return { done, failed: 0, errors: [] };
}
