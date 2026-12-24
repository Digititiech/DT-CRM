import { and, asc, desc, eq, ilike, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { withActor, withSystem, type Actor, type Db, type Tx } from "@/db/client";
import * as s from "@/db/schema";

export class TaskError extends Error {}

export type TaskView = "mine" | "created" | "team" | "done";
export type TaskSource = "manual" | "automation" | "mention" | "message";

export type TaskInput = {
  title: string;
  notes?: string | null;
  dueAt?: Date | null;
  remindMinutes?: number | null;
  assigneeUserId?: string | null;
  contactId?: string | null;
  workItemId?: string | null;
  conversationId?: string | null;
  source?: TaskSource;
};

const uidOf = (a: Actor) => (a.kind === "user" ? a.userId : null);

async function audit(tx: Tx, actor: Actor, id: string, action: string, data: object = {}) {
  await tx.insert(s.auditLog).values({ actorUserId: uidOf(actor), entity: "task", entityId: id, action, data });
}

function clean(v: TaskInput) {
  const title = v.title?.trim();
  if (!title) throw new TaskError("title required");
  if (title.length > 300) throw new TaskError("title too long");
  const remind = v.remindMinutes ?? null;
  if (remind !== null && (!Number.isInteger(remind) || remind < 0 || remind > 60 * 24 * 14)) throw new TaskError("bad reminder");
  if (remind !== null && !v.dueAt) throw new TaskError("reminder needs a due time");
  return { title, notes: v.notes?.trim() || null, dueAt: v.dueAt ?? null, remindMinutes: remind };
}

/** Creates a task. The assignee defaults to the actor; someone else is told by a notification. */
export async function createTask(actor: Actor, v: TaskInput, tx?: Tx) {
  const run = async (t: Tx) => {
    const c = clean(v);
    const me = uidOf(actor);
    const assignee = v.assigneeUserId || me;
    if (!assignee) throw new TaskError("assignee required");
    const [u] = await t.select({ id: s.user.id, active: s.user.active }).from(s.user).where(eq(s.user.id, assignee));
    if (!u || !u.active) throw new TaskError("unknown assignee");
    let contactId = v.contactId ?? null;
    if (v.workItemId) {
      const [w] = await t.select({ contactId: s.workItem.contactId }).from(s.workItem).where(eq(s.workItem.id, v.workItemId));
      if (!w) throw new TaskError("unknown request");
      contactId ??= w.contactId;
    }
    if (v.conversationId) {
      const [cv] = await t.select({ contactId: s.conversation.contactId }).from(s.conversation).where(eq(s.conversation.id, v.conversationId));
      if (!cv) throw new TaskError("unknown conversation");
      contactId ??= cv.contactId;
    }
    if (contactId) {
      const [ct] = await t.select({ id: s.contact.id }).from(s.contact).where(eq(s.contact.id, contactId));
      if (!ct) throw new TaskError("unknown contact");
    }
    const [row] = await t
      .insert(s.task)
      .values({
        ...c,
        assigneeUserId: assignee,
        createdByUserId: me,
        contactId,
        workItemId: v.workItemId ?? null,
        conversationId: v.conversationId ?? null,
        source: v.source ?? (actor.kind === "system" ? "automation" : "manual"),
      })
      .returning();
    if (assignee !== me) await t.insert(s.notification).values({ userId: assignee, kind: "task.assigned", title: c.title, link: "/tasks" });
    await audit(t, actor, row.id, "created", { assignee, source: row.source });
    return row;
  };
  return tx ? run(tx) : withActor(actor, run);
}

export async function updateTask(actor: Actor, id: string, v: TaskInput) {
  return withActor(actor, async (tx) => {
    const [cur] = await tx.select().from(s.task).where(eq(s.task.id, id));
    if (!cur) throw new TaskError("not found");
    const c = clean(v);
    const assignee = v.assigneeUserId || cur.assigneeUserId;
    if (assignee !== cur.assigneeUserId) {
      const [u] = await tx.select({ active: s.user.active }).from(s.user).where(eq(s.user.id, assignee));
      if (!u?.active) throw new TaskError("unknown assignee");
    }
    const dueChanged = (c.dueAt?.getTime() ?? null) !== (cur.dueAt?.getTime() ?? null) || c.remindMinutes !== cur.remindMinutes;
    await tx
      .update(s.task)
      .set({ ...c, assigneeUserId: assignee, remindedAt: dueChanged ? null : cur.remindedAt })
      .where(eq(s.task.id, id));
    if (assignee !== cur.assigneeUserId && assignee !== uidOf(actor))
      await tx.insert(s.notification).values({ userId: assignee, kind: "task.assigned", title: c.title, link: "/tasks" });
    await audit(tx, actor, id, "updated", { assignee: assignee !== cur.assigneeUserId ? assignee : undefined });
  });
}

export async function setTaskDone(actor: Actor, id: string, done: boolean) {
  return withActor(actor, async (tx) => {
    const r = await tx
      .update(s.task)
      .set({ status: done ? "done" : "open", doneAt: done ? new Date() : null })
      .where(eq(s.task.id, id))
      .returning({ id: s.task.id, createdBy: s.task.createdByUserId, assignee: s.task.assigneeUserId, title: s.task.title });
    if (!r.length) throw new TaskError("not found");
    const me = uidOf(actor);
    if (done && r[0].createdBy && r[0].createdBy !== me && r[0].createdBy !== r[0].assignee)
      await tx.insert(s.notification).values({ userId: r[0].createdBy, kind: "task.done", title: r[0].title, link: "/tasks?view=created" });
    await audit(tx, actor, id, done ? "done" : "reopened");
  });
}

export async function deleteTask(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const r = await tx.delete(s.task).where(eq(s.task.id, id)).returning({ id: s.task.id });
    if (!r.length) throw new TaskError("not found");
    await audit(tx, actor, id, "deleted");
  });
}

export type TaskRow = Awaited<ReturnType<typeof listTasks>>[number];

/** Tasks for one view; what is visible at all is decided by RLS. */
export async function listTasks(actor: Actor, view: TaskView = "mine", q = "", opts: { contactId?: string; workItemId?: string; limit?: number } = {}) {
  return withActor(actor, async (tx) => {
    const me = uidOf(actor) ?? "";
    const assignee = alias(s.user, "assignee");
    const conds = [];
    if (view === "mine") conds.push(eq(s.task.assigneeUserId, me), eq(s.task.status, "open"));
    if (view === "created") conds.push(eq(s.task.createdByUserId, me), ne(s.task.assigneeUserId, me), eq(s.task.status, "open"));
    if (view === "team") conds.push(eq(s.task.status, "open"));
    if (view === "done") conds.push(eq(s.task.status, "done"));
    if (opts.contactId) conds.push(eq(s.task.contactId, opts.contactId));
    if (opts.workItemId) conds.push(eq(s.task.workItemId, opts.workItemId));
    const term = q.trim();
    if (term) conds.push(or(ilike(s.task.title, `%${term}%`), ilike(s.contact.name, `%${term}%`)));
    return tx
      .select({
        id: s.task.id,
        title: s.task.title,
        notes: s.task.notes,
        dueAt: s.task.dueAt,
        remindMinutes: s.task.remindMinutes,
        status: s.task.status,
        doneAt: s.task.doneAt,
        source: s.task.source,
        assigneeUserId: s.task.assigneeUserId,
        assigneeName: assignee.name,
        createdByUserId: s.task.createdByUserId,
        contactId: s.task.contactId,
        contactName: s.contact.name,
        contactPhone: s.contact.phone,
        workItemId: s.task.workItemId,
        workItemRef: s.workItem.ref,
        workItemType: s.workItemType.nameAr,
        workItemTypeEn: s.workItemType.nameEn,
        conversationId: s.task.conversationId,
      })
      .from(s.task)
      .innerJoin(assignee, eq(assignee.id, s.task.assigneeUserId))
      .leftJoin(s.contact, eq(s.contact.id, s.task.contactId))
      .leftJoin(s.workItem, eq(s.workItem.id, s.task.workItemId))
      .leftJoin(s.workItemType, eq(s.workItemType.id, s.workItem.typeId))
      .where(and(...conds))
      .orderBy(view === "done" ? desc(s.task.doneAt) : sql`${s.task.dueAt} asc nulls last`, asc(s.task.createdAt))
      .limit(opts.limit ?? 300);
  });
}

/** Counts of open tasks assigned to the actor: all, overdue. Used for the badge in the rail. */
export async function myOpenCounts(actor: Actor, now = new Date()) {
  return withActor(actor, async (tx) => {
    const me = uidOf(actor) ?? "";
    const [r] = await tx
      .select({
        open: sql<number>`count(*)::int`,
        late: sql<number>`count(*) filter (where ${s.task.dueAt} < ${now})::int`,
      })
      .from(s.task)
      .where(and(eq(s.task.assigneeUserId, me), eq(s.task.status, "open")));
    return r ?? { open: 0, late: 0 };
  });
}

export type TaskGroup = "late" | "today" | "upcoming" | "someday";

/** Puts a task in one of the page's groups, using the company's clock (Asia/Dubai by default). */
export function groupOf(dueAt: Date | null, now = new Date(), timeZone = "Asia/Dubai"): TaskGroup {
  if (!dueAt) return "someday";
  if (dueAt < now) return "late";
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return day(dueAt) === day(now) ? "today" : "upcoming";
}

/** Worker: notify assignees whose reminder time has come, once per due time. */
export async function sendTaskReminders(companyId: string, now = new Date(), db?: Db) {
  return withSystem(
    companyId,
    async (tx) => {
      const due = await tx
        .select({ id: s.task.id, title: s.task.title, userId: s.task.assigneeUserId })
        .from(s.task)
        .where(
          and(
            eq(s.task.status, "open"),
            isNotNull(s.task.dueAt),
            isNotNull(s.task.remindMinutes),
            isNull(s.task.remindedAt),
            lte(sql`${s.task.dueAt} - make_interval(mins => ${s.task.remindMinutes})`, now),
          ),
        )
        .limit(500);
      for (const t of due) {
        await tx.insert(s.notification).values({ userId: t.userId, kind: "task.reminder", title: t.title, link: "/tasks" });
        await tx.update(s.task).set({ remindedAt: now }).where(eq(s.task.id, t.id));
      }
      return due.length;
    },
    db,
  );
}
