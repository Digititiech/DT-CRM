import { and, eq, isNull, sql } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";

export type Workload = { contacts: number; items: number; tasks: number; numbers: number };

/** What an employee holds: owned customers, open requests, open tasks, numbers they own. */
export async function workloadOf(actor: Actor, userId: string): Promise<Workload> {
  return withActor(actor, async (tx) => {
    const one = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
    return {
      contacts: await one(tx.select({ n: sql<number>`count(*)::int` }).from(s.contact).where(eq(s.contact.ownerUserId, userId))),
      items: await one(tx.select({ n: sql<number>`count(*)::int` }).from(s.workItem).where(and(eq(s.workItem.assigneeUserId, userId), eq(s.workItem.status, "open"), isNull(s.workItem.archivedAt)))),
      tasks: await one(tx.select({ n: sql<number>`count(*)::int` }).from(s.task).where(and(eq(s.task.assigneeUserId, userId), eq(s.task.status, "open")))),
      numbers: await one(tx.select({ n: sql<number>`count(*)::int` }).from(s.whatsappNumber).where(eq(s.whatsappNumber.ownerUserId, userId))),
    };
  });
}

/**
 * Hands one employee's work to another in one step (e.g. when they leave).
 * `to` null sends customers to the assignment queue. Logged per customer in
 * the audit log, so each customer's history shows the move.
 */
export async function reassignAll(actor: Actor, from: string, to: string | null, what: { contacts: boolean; items: boolean; tasks: boolean; numbers: boolean }) {
  if (actor.kind !== "system" && actor.role !== "admin" && actor.role !== "manager") throw new Error("not allowed");
  if (from === to) throw new Error("choose another employee");
  return withActor(actor, async (tx) => {
    if (to) {
      const [u] = await tx.select({ id: s.user.id }).from(s.user).where(and(eq(s.user.id, to), eq(s.user.active, true)));
      if (!u) throw new Error("employee not found or inactive");
    }
    const by = actor.kind === "user" ? actor.userId : null;
    const done: Workload = { contacts: 0, items: 0, tasks: 0, numbers: 0 };
    // Open cards follow their customer's owner (database trigger), so count them before and after.
    const openOf = async () => (await tx.select({ id: s.workItem.id }).from(s.workItem).where(and(eq(s.workItem.assigneeUserId, from), eq(s.workItem.status, "open")))).length;
    const itemsBefore = await openOf();
    if (what.contacts) {
      const moved = await tx.update(s.contact).set({ ownerUserId: to, updatedAt: new Date() }).where(eq(s.contact.ownerUserId, from)).returning({ id: s.contact.id });
      done.contacts = moved.length;
      for (let i = 0; i < moved.length; i += 1000)
        await tx.insert(s.auditLog).values(moved.slice(i, i + 1000).map((c) => ({ actorUserId: by, entity: "contact", entityId: c.id, action: "owner_assigned", data: { from, to, reason: "bulk_reassign" } })));
    }
    if (what.items) await tx.update(s.workItem).set({ assigneeUserId: to, updatedAt: new Date() }).where(and(eq(s.workItem.assigneeUserId, from), eq(s.workItem.status, "open")));
    done.items = itemsBefore - (await openOf());
    if (what.tasks && to) done.tasks = (await tx.update(s.task).set({ assigneeUserId: to }).where(and(eq(s.task.assigneeUserId, from), eq(s.task.status, "open"))).returning({ id: s.task.id })).length;
    if (what.numbers) done.numbers = (await tx.update(s.whatsappNumber).set({ ownerUserId: to }).where(eq(s.whatsappNumber.ownerUserId, from)).returning({ id: s.whatsappNumber.id })).length;
    await tx.insert(s.auditLog).values({ actorUserId: by, entity: "user", entityId: from, action: "work.reassigned", data: { to, ...done } });
    if (to && (done.contacts || done.items || done.tasks))
      await tx.insert(s.notification).values({ userId: to, kind: "bulk_assigned", title: "نُقل إليك عمل زميل", body: `${done.contacts} عميل · ${done.items} طلب · ${done.tasks} مهمة`, link: "/contacts?view=mine" });
    return done;
  });
}
