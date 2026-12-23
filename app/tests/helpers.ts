import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../src/db/schema";
import type { Db } from "../src/db/client";

import { ownerUrl, appUrl } from "./urls";
export { ownerUrl, appUrl };

/** Connected as the restricted app role: RLS applies. */
export function appDb(): { db: Db; pool: Pool } {
  const pool = new Pool({ connectionString: appUrl, max: 4 });
  return { db: drizzle(pool, { schema }), pool };
}

/** Connected as owner: bypasses RLS, for fixtures only. */
export function ownerDb(): { db: Db; pool: Pool } {
  const pool = new Pool({ connectionString: ownerUrl, max: 2 });
  return { db: drizzle(pool, { schema }), pool };
}

export async function resetData(pool: Pool) {
  await pool.query(`TRUNCATE "user", contact, whatsapp_number, work_item_type, tag, setting, audit_log, import_map RESTART IDENTITY CASCADE`);
}
