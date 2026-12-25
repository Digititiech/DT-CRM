import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";
import { agentContactScope } from "@/lib/visibility";

/** Midnight in Dubai for `now` (the day "new today" counts from). */
export function dubaiDayStart(now = new Date()) {
  return new Date(now.getTime() - (((now.getUTCHours() + 4) % 24) * 3600e3 + now.getUTCMinutes() * 60e3 + now.getUTCSeconds() * 1e3 + now.getUTCMilliseconds()));
}

/** Cards created today that the user can see, per workflow (same scope as home's "new today"). */
export async function newTodayByType(actor: Actor, now = new Date()) {
  const since = dubaiDayStart(now);
  const rows = await withActor(actor, (tx) =>
    tx
      .select({ typeId: s.workItem.typeId, typeKey: s.workItemType.key, n: sql<number>`count(*)::int` })
      .from(s.workItem)
      .innerJoin(s.workItemType, eq(s.workItemType.id, s.workItem.typeId))
      .where(and(gte(s.workItem.createdAt, since), isNull(s.workItem.archivedAt), agentContactScope(actor, s.workItem.contactId)))
      .groupBy(s.workItem.typeId, s.workItemType.key),
  );
  return { since, rows, byTypeId: new Map(rows.map((r) => [r.typeId, r.n])) };
}

/** Where home's "new today" should land: the workflow with the most new cards, highlighted. */
export function freshHref(rows: { typeKey: string; n: number }[]) {
  const top = [...rows].sort((a, b) => b.n - a.n)[0];
  return top ? `/work?type=${top.typeKey}&fresh=1&sort=created` : "/work?sort=created";
}
