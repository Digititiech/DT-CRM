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

/** The company every test works in, and a second one to prove isolation. */
export const CO = "00000000-0000-4000-8000-000000000001";
export const OTHER_CO = "00000000-0000-4000-8000-000000000002";

/** Connected as owner: bypasses RLS, for fixtures only. New rows default to company CO. */
export function ownerDb(): { db: Db; pool: Pool } {
  const pool = new Pool({ connectionString: ownerUrl, max: 2, options: `-c app.company_id=${CO}` });
  return { db: drizzle(pool, { schema }), pool };
}

export async function resetData(pool: Pool) {
  await pool.query(`TRUNCATE company, "user", contact, whatsapp_number, work_item_type, tag, setting, audit_log, import_map RESTART IDENTITY CASCADE`);
  await pool.query(`INSERT INTO company (id, name, slug) VALUES ($1, 'Test company', 'test'), ($2, 'Other company', 'other')`, [CO, OTHER_CO]);
}
