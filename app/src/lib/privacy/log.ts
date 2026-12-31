import { sql } from "drizzle-orm";
import { withActor, type Actor, type Tx } from "@/db/client";

/**
 * Someone who is not the customer's responsible employee opened the chat (a manager, customer service, the
 * platform's team). Written by the server as it hands the chat over, once a day per person and customer, so it
 * cannot be switched off from the browser. Read in Settings → Privacy.
 */
export async function noteChatViewed(tx: Tx, actor: Actor, c: { id: string; ownerUserId: string | null; isGroup: boolean }) {
  if (actor.kind !== "user" || c.isGroup || !c.ownerUserId || c.ownerUserId === actor.userId) return;
  await tx.execute(sql`
    INSERT INTO audit_log (actor_user_id, entity, entity_id, action, data)
    SELECT ${actor.userId}, 'chat', ${c.id}, 'chat.viewed', jsonb_build_object('role', ${actor.role}::text, 'owner', ${c.ownerUserId}::text)
    WHERE app.first_view_today(${c.id}, ${actor.userId})`);
}

export type ViewRow = { id: number; at: Date; actor: string | null; contact_id: string; customer: string | null; phone: string | null; owner: string | null };

export async function chatViews(actor: Actor, opts: { userId?: string | null; before?: number | null; limit?: number } = {}) {
  if (actor.kind === "user" && actor.role === "agent") throw new Error("not allowed");
  const userId = opts.userId || null, before = opts.before || null, limit = Math.min(opts.limit ?? 50, 200);
  return withActor(actor, async (tx) => (await tx.execute<ViewRow>(sql`
    SELECT a.id, a.at, u.name AS actor, a.entity_id AS contact_id, c.name AS customer, c.phone, o.name AS owner
    FROM audit_log a LEFT JOIN "user" u ON u.id = a.actor_user_id LEFT JOIN contact c ON c.id::text = a.entity_id LEFT JOIN "user" o ON o.id = a.data->>'owner'
    WHERE a.entity = 'chat' AND (${userId}::text IS NULL OR a.actor_user_id = ${userId}::text) AND (${before}::bigint IS NULL OR a.id < ${before}::bigint)
    ORDER BY a.id DESC LIMIT ${limit}`)).rows);
}
