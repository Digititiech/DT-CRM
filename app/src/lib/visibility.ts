import { sql, type SQL, type AnyColumn } from "drizzle-orm";
import type { Actor } from "@/db/client";

/**
 * Speed only, not security (RLS stays the guard): for an employee who sees
 * only their own customers, narrow a query to those customers up front, so
 * the database reads a few rows through indexes instead of checking all.
 * Returns undefined for everyone who sees all customers.
 */
export function agentContactScope(actor: Actor, contactIdCol: AnyColumn | SQL): SQL | undefined {
  if (actor.kind !== "user" || actor.role !== "agent" || actor.seeAll) return undefined;
  const me = actor.userId;
  return sql`${contactIdCol} IN (
    SELECT c.id FROM contact c WHERE c.owner_user_id = ${me}
    UNION SELECT f.contact_id FROM contact_follower f WHERE f.user_id = ${me}
    UNION SELECT cv.contact_id FROM conversation cv JOIN contact c2 ON c2.id = cv.contact_id AND c2.owner_user_id IS NULL
          WHERE cv.number_id IN (SELECT h.number_id FROM number_handler h WHERE h.user_id = ${me} UNION SELECT n.id FROM whatsapp_number n WHERE n.owner_user_id = ${me})
    UNION SELECT w.contact_id FROM work_item w WHERE w.assignee_user_id = ${me}
    UNION SELECT w.contact_id FROM work_item w JOIN work_item_watcher ww ON ww.work_item_id = w.id WHERE ww.user_id = ${me}
  )`;
}
