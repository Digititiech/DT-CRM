import { sql } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import type { MetaEvent } from "./webhook";

/** Stores events as they came; a repeat of a stored one is dropped. Returns how many were new. */
export async function storeEvents(events: MetaEvent[], db: Db = getDb()) {
  if (!events.length) return 0;
  // Postgres text can't hold a NUL, and one bad character must not lose the whole delivery.
  const rows = events.map((e) => ({ k: e.key, o: e.object, a: e.assetId, t: e.type, p: e.payload }));
  const json = JSON.stringify(rows).replace(/\\u0000/g, "");
  const r = await db.execute(sql`
    INSERT INTO meta_event (event_key, object, asset_external_id, type, payload)
    SELECT x.k, x.o, x.a, x.t, x.p FROM jsonb_to_recordset(${json}::jsonb) AS x(k text, o text, a text, t text, p jsonb)
    ON CONFLICT (event_key) DO NOTHING`);
  return r.rowCount ?? 0;
}

export const MAX_ATTEMPTS = 6;
type Row = { id: string; object: MetaEvent["object"]; asset_external_id: string; type: MetaEvent["type"]; payload: Record<string, unknown>; attempts: number };
export type EventHandler = (companyId: string, e: { object: MetaEvent["object"]; assetId: string; type: MetaEvent["type"]; payload: Record<string, unknown> }) => Promise<void>;

/**
 * Worker: handles waiting events in the order they came. An event is claimed before it is handled (two workers never
 * take the same one), retried with a growing wait, and set aside as failed after six tries. Handlers must be safe to
 * run again: a crash after the work but before the mark repeats it.
 */
export async function processEvents(handle: EventHandler, db: Db = getDb(), limit = 100, now = new Date()) {
  const claimed = await db.execute<Row>(sql`
    UPDATE meta_event SET attempts = attempts + 1, next_at = ${now.toISOString()}::timestamptz + interval '2 minutes'
    WHERE id IN (SELECT id FROM meta_event WHERE status = 'pending' AND next_at <= ${now.toISOString()}::timestamptz ORDER BY id LIMIT ${limit} FOR UPDATE SKIP LOCKED)
    RETURNING id, object, asset_external_id, type, payload, attempts`);
  const rows = claimed.rows.sort((a, b) => Number(a.id) - Number(b.id));
  let done = 0;
  for (const r of rows) {
    const kind = r.object === "whatsapp_business_account" ? "whatsapp" : r.object;
    const companyId = (await db.execute<{ c: string | null }>(sql`SELECT app.company_of_meta(${kind}, ${r.asset_external_id}) AS c`)).rows[0]?.c ?? null;
    if (!companyId) {
      // Not linked (any more): nothing of it is kept.
      await db.execute(sql`UPDATE meta_event SET status = 'ignored', payload = '{}', error = 'asset not linked' WHERE id = ${r.id}`);
      continue;
    }
    try {
      await handle(companyId, { object: r.object, assetId: r.asset_external_id, type: r.type, payload: r.payload });
      await db.execute(sql`UPDATE meta_event SET status = 'done', company_id = ${companyId}, error = NULL WHERE id = ${r.id}`);
      done++;
    } catch (e) {
      const last = r.attempts >= MAX_ATTEMPTS;
      const wait = 30 * 2 ** (r.attempts - 1); // 30 s, 1, 2, 4, 8 minutes
      // The class of the error only: messages from a database or from Meta may carry a customer's words or a token.
      await db.execute(sql`
        UPDATE meta_event SET status = ${last ? "failed" : "pending"}, company_id = ${companyId}, error = ${e instanceof Error ? e.name : "error"},
          next_at = ${new Date(now.getTime() + wait * 1000).toISOString()}::timestamptz WHERE id = ${r.id}`);
    }
  }
  return done;
}
