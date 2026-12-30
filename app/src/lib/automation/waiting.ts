import { sql } from "drizzle-orm";
import { withActor, type Actor, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { assertConfirmed } from "@/lib/delete/service";
import { AUTO_QUEUED } from "./engine";

/**
 * Automatic messages written but not sent yet: they leave each number one by one, in working hours. Switching a rule off
 * does not take back what it has already written (owner's case, 2026-12-31: an outside system loaded thousands of
 * customers and a rule wrote each of them a message), so they can be seen and cancelled here.
 */
export type WaitingGroup = { numberId: string; number: string; origin: "automation" | "api" | "finance"; count: number; first: string; last: string; sample: string | null };
export type WaitingPick = { numberId?: string | null; origin?: WaitingGroup["origin"] | null };
const ORIGIN = sql`coalesce(m.origin, 'automation')`;

export async function waitingTx(tx: Tx): Promise<WaitingGroup[]> {
  const { rows } = await tx.execute<{ number_id: string; label: string; origin: WaitingGroup["origin"]; n: number; first: Date; last: Date; sample: string | null }>(sql`
    SELECT c.number_id, w.label, ${ORIGIN} AS origin, count(*)::int AS n, min(m.scheduled_at) AS first, max(m.scheduled_at) AS last,
      left((array_agg(m.body ORDER BY m.scheduled_at) FILTER (WHERE m.body IS NOT NULL))[1], 160) AS sample
    FROM message m JOIN conversation c ON c.id = m.conversation_id JOIN whatsapp_number w ON w.id = c.number_id
    WHERE m.status = 'scheduled' AND ${AUTO_QUEUED}
    GROUP BY c.number_id, w.label, ${ORIGIN} ORDER BY n DESC, w.label`);
  return rows.map((r) => ({ numberId: r.number_id, number: r.label, origin: r.origin, count: r.n, first: new Date(r.first).toISOString(), last: new Date(r.last).toISOString(), sample: r.sample }));
}

/** Never touches what an employee scheduled, nor campaigns (they have their own pause). */
export async function cancelWaitingTx(tx: Tx, pick: WaitingPick, by: string | null, via: "app" | "api"): Promise<number> {
  const { rows } = await tx.execute<{ id: string }>(sql`
    DELETE FROM message m USING conversation c
    WHERE c.id = m.conversation_id AND m.status = 'scheduled' AND ${AUTO_QUEUED}
      ${pick.numberId ? sql`AND c.number_id = ${pick.numberId}` : sql``} ${pick.origin ? sql`AND ${ORIGIN} = ${pick.origin}` : sql``}
    RETURNING m.id`);
  if (rows.length) await tx.insert(s.auditLog).values({ actorUserId: by, entity: "automation", entityId: pick.numberId ?? "all", action: "waiting.cancelled", data: { count: rows.length, origin: pick.origin ?? "all", via } });
  return rows.length;
}

export const waitingMessages = (actor: Actor) => withActor(actor, waitingTx);
export async function cancelWaiting(actor: Actor, pick: WaitingPick, word: string) {
  assertConfirmed(word);
  if (actor.kind !== "user" || actor.role !== "admin") throw new Error("only a company admin can delete");
  return withActor(actor, (tx) => cancelWaitingTx(tx, pick, actor.userId, "app"));
}
