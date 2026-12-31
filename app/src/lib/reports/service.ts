import { sql, type SQL } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";

/**
 * Basic manager reports (in scope; deeper ones are phase 2): requests by type,
 * stage and employee, close results and reasons, complaints by type, ratings,
 * message volume. Each number is a count over the chosen period.
 */
export type Period = 7 | 30 | 90 | 365;

const manager = (a: Actor) => a.kind === "system" || a.role === "admin" || a.role === "manager";

export async function reportData(actor: Actor, days: Period) {
  if (!manager(actor)) throw new Error("not allowed");
  return withActor(actor, async (tx) => {
    const since = sql`now() - make_interval(days => ${days})`;
    const q = async <T extends Record<string, unknown>>(query: SQL) => (await tx.execute<T>(query)).rows;
    const byType = await q<{ type: string; created: number; won: number; lost: number; abandoned: number; open_now: number }>(sql`
      SELECT t.name_ar AS type,
        count(w.id) FILTER (WHERE w.created_at >= ${since})::int AS created,
        count(w.id) FILTER (WHERE w.status = 'won' AND w.updated_at >= ${since})::int AS won,
        count(w.id) FILTER (WHERE w.status = 'lost' AND w.updated_at >= ${since})::int AS lost,
        count(w.id) FILTER (WHERE w.status = 'abandoned' AND w.updated_at >= ${since})::int AS abandoned,
        count(w.id) FILTER (WHERE w.status = 'open' AND w.archived_at IS NULL)::int AS open_now
      FROM work_item_type t LEFT JOIN work_item w ON w.type_id = t.id
      WHERE t.active GROUP BY t.id, t.name_ar, t.position ORDER BY t.position`);
    const byEmployee = await q<{ name: string; open_now: number; created: number; won: number; lost: number; customers: number }>(sql`
      SELECT u.name,
        (SELECT count(*)::int FROM work_item w WHERE w.assignee_user_id = u.id AND w.status = 'open' AND w.archived_at IS NULL) AS open_now,
        (SELECT count(*)::int FROM work_item w WHERE w.assignee_user_id = u.id AND w.created_at >= ${since}) AS created,
        (SELECT count(*)::int FROM work_item w WHERE w.assignee_user_id = u.id AND w.status = 'won' AND w.updated_at >= ${since}) AS won,
        (SELECT count(*)::int FROM work_item w WHERE w.assignee_user_id = u.id AND w.status = 'lost' AND w.updated_at >= ${since}) AS lost,
        (SELECT count(*)::int FROM contact c WHERE c.owner_user_id = u.id) AS customers
      FROM "user" u WHERE u.active ORDER BY open_now DESC, u.name LIMIT 50`);
    const reasons = await q<{ status: string; reason: string; n: number }>(sql`
      SELECT status::text AS status, coalesce(nullif(trim(status_reason), ''), '—') AS reason, count(*)::int AS n
      FROM work_item WHERE status IN ('lost','abandoned') AND updated_at >= ${since}
      GROUP BY 1, 2 ORDER BY n DESC LIMIT 15`);
    const complaints = await q<{ kind: string; n: number; open_now: number }>(sql`
      SELECT coalesce(w.data->>'complaint_type', '—') AS kind, count(*)::int AS n, count(*) FILTER (WHERE w.status = 'open')::int AS open_now
      FROM work_item w JOIN work_item_type t ON t.id = w.type_id
      WHERE t.key = 'complaint' AND w.created_at >= ${since} GROUP BY 1 ORDER BY n DESC LIMIT 20`);
    const [ratings] = await q<{ n: number; avg: number | null; good: number }>(sql`
      SELECT count(*)::int AS n, round(avg((s.data->>'score')::numeric), 2)::float AS avg, count(*) FILTER (WHERE (s.data->>'score')::numeric >= 4)::int AS good
      FROM form_submission s JOIN form f ON f.id = s.form_id
      WHERE f.slug = 'rating' AND s.created_at >= ${since} AND (s.data->>'score') ~ '^[0-9]+$'`);
    const [volume] = await q<{ inbound: number; outbound: number; new_customers: number }>(sql`
      SELECT (SELECT count(*)::int FROM message WHERE direction = 'in' AND created_at >= ${since}) AS inbound,
             (SELECT count(*)::int FROM message WHERE direction = 'out' AND status IN ('sent','delivered','read') AND created_at >= ${since}) AS outbound,
             (SELECT count(*)::int FROM contact WHERE created_at >= ${since}) AS new_customers`);
    return { days, byType, byEmployee, reasons, complaints, ratings, volume };
  });
}

/** Audit log page (chat views have their own page, Settings → Privacy, and show here only when asked for): newest first, optional filters, paged by id. */
export async function auditEntries(actor: Actor, opts: { entity?: string | null; userId?: string | null; before?: number | null; limit?: number } = {}) {
  if (!manager(actor)) throw new Error("not allowed");
  const limit = Math.min(opts.limit ?? 100, 200);
  const entity = opts.entity || null, userId = opts.userId || null, before = opts.before || null;
  return withActor(actor, async (tx) =>
    (
      await tx.execute<{ id: number; at: Date; actor: string | null; entity: string; entity_id: string; action: string; data: Record<string, unknown> }>(sql`
        SELECT a.id, a.at, u.name AS actor, a.entity, a.entity_id, a.action, a.data
        FROM audit_log a LEFT JOIN "user" u ON u.id = a.actor_user_id
        WHERE (a.entity = ${entity}::text OR (${entity}::text IS NULL AND a.entity <> 'chat'))
          AND (${userId}::text IS NULL OR a.actor_user_id = ${userId}::text)
          AND (${before}::bigint IS NULL OR a.id < ${before}::bigint)
        ORDER BY a.id DESC LIMIT ${limit}`)
    ).rows,
  );
}
