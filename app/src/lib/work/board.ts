import { and, desc, eq, ilike, isNotNull, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";
import type { FieldDef } from "./defaults";
import type { WorkType } from "./service";

export type CardStatus = "open" | "won" | "lost" | "abandoned";
export type BoardQuery = {
  typeKey: string;
  assignee?: string | null;
  /** One status, "closed" (won, lost or abandoned), or "all". Default open. */
  status?: CardStatus | "closed" | "all";
  q?: string;
  sort?: "activity" | "created";
  /** yyyy-mm-dd, inclusive, in Dubai time; on the date the card was created (or last active). */
  from?: string | null;
  to?: string | null;
  dateBy?: "created" | "activity";
  /** Archived cards instead of current ones. */
  archived?: boolean;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The filters every board, list and export share. */
export function boardWhere(actor: Actor, typeId: string, v: BoardQuery): SQL[] {
  const c: (SQL | undefined)[] = [eq(s.workItem.typeId, typeId), v.archived ? isNotNull(s.workItem.archivedAt) : isNull(s.workItem.archivedAt)];
  const st = v.status ?? "open";
  if (st === "closed") c.push(ne(s.workItem.status, "open"));
  else if (st !== "all") c.push(eq(s.workItem.status, st));
  if (v.assignee === "me") c.push(eq(s.workItem.assigneeUserId, uid(actor)));
  else if (v.assignee === "none") c.push(isNull(s.workItem.assigneeUserId));
  else if (v.assignee) c.push(eq(s.workItem.assigneeUserId, v.assignee));
  const col = v.dateBy === "activity" ? s.workItem.lastActivityAt : s.workItem.createdAt;
  if (v.from && DAY.test(v.from)) c.push(sql`${col} >= (${v.from}::date)::timestamp AT TIME ZONE 'Asia/Dubai'`);
  if (v.to && DAY.test(v.to)) c.push(sql`${col} < ((${v.to}::date + 1)::timestamp AT TIME ZONE 'Asia/Dubai')`);
  const term = (v.q ?? "").trim().replace(/^#/, "");
  if (term) {
    const digits = term.replace(/\D/g, "");
    c.push(
      or(
        /^\d+$/.test(term) ? eq(s.workItem.ref, Number(term)) : undefined,
        ilike(s.contact.name, `%${term}%`),
        ilike(s.workItem.title, `%${term}%`),
        digits.length >= 4 ? ilike(s.contact.phone, `%${digits}%`) : undefined,
      ),
    );
  }
  return c.filter(Boolean) as SQL[];
}

const uid = (a: Actor) => (a.kind === "user" ? a.userId : "");
const WID = sql.raw(`"work_item"."id"`);

/** Open (not archived) items per type, for the type tabs. */
export async function openCountsByType(actor: Actor) {
  return withActor(actor, async (tx) => {
    const rows = await tx
      .select({ typeId: s.workItem.typeId, n: sql<number>`count(*)::int` })
      .from(s.workItem)
      .where(and(eq(s.workItem.status, "open"), isNull(s.workItem.archivedAt)))
      .groupBy(s.workItem.typeId);
    return new Map(rows.map((r) => [r.typeId, r.n]));
  });
}

/** Board for one type: filtered cards with what the card shows, plus per-stage amount totals. */
export async function boardView(actor: Actor, v: BoardQuery) {
  return withActor(actor, async (tx) => {
    const [type] = (await tx.select().from(s.workItemType).where(eq(s.workItemType.key, v.typeKey))) as WorkType[];
    if (!type) throw new Error(`unknown type ${v.typeKey}`);
    const c = boardWhere(actor, type.id, v);
    const items = await tx
      .select({
        id: s.workItem.id,
        ref: s.workItem.ref,
        stage: s.workItem.stage,
        status: s.workItem.status,
        title: s.workItem.title,
        data: s.workItem.data,
        assigneeUserId: s.workItem.assigneeUserId,
        lastActivityAt: s.workItem.lastActivityAt,
        createdAt: s.workItem.createdAt,
        contactId: s.contact.id,
        contactName: s.contact.name,
        contactPhone: s.contact.phone,
        openTasks: sql<number>`(SELECT count(*)::int FROM task t WHERE t.work_item_id = ${WID} AND t.status = 'open')`,
        // The customer's newest chat (row security applies), for the chat button on the card.
        chat: sql<{ id: string; unread: number } | null>`(SELECT json_build_object('id', cv.id, 'unread', (SELECT coalesce(sum(o.unread_count), 0)::int FROM conversation o WHERE o.contact_id = cv.contact_id)) FROM conversation cv WHERE cv.contact_id = "contact"."id" ORDER BY cv.last_message_at DESC NULLS LAST LIMIT 1)`,
      })
      .from(s.workItem)
      .innerJoin(s.contact, eq(s.contact.id, s.workItem.contactId))
      .where(and(...c))
      .orderBy(v.sort === "created" ? desc(s.workItem.createdAt) : desc(s.workItem.lastActivityAt))
      .limit(1500);
    const money = (type.fields as FieldDef[]).find((f) => f.type === "money");
    const files = (type.fields as FieldDef[]).filter((f) => f.type === "file").map((f) => f.key);
    const amountOf = (d: unknown) => {
      if (!money) return 0;
      const x = Number((d as Record<string, unknown>)?.[money.key]);
      return Number.isFinite(x) ? x : 0;
    };
    const fileCount = (d: unknown) => files.reduce((n, k) => n + (Array.isArray((d as Record<string, unknown>)?.[k]) ? ((d as Record<string, unknown[]>)[k]).length : 0), 0);
    const totals = new Map<string, number>();
    for (const i of items) totals.set(i.stage, (totals.get(i.stage) ?? 0) + amountOf(i.data));
    // Every matching card (the board shows at most 1,500), for "pick all N".
    const [{ matching }] = await tx.select({ matching: sql<number>`count(*)::int` }).from(s.workItem).innerJoin(s.contact, eq(s.contact.id, s.workItem.contactId)).where(and(...c));
    return { type, money, items: items.map((i) => ({ ...i, amount: amountOf(i.data), files: fileCount(i.data) })), totals, matching };
  });
}
