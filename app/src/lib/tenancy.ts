import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import * as s from "@/db/schema";

/** The company that owns a WhatsApp number, found by device id or phone (works before any company is set). */
export async function companyOfNumber(deviceId: string | null, phone: string | null, db: Db = getDb()): Promise<string | null> {
  const r = await db.execute<{ c: string | null }>(sql`select app.company_of_number(${deviceId}, ${phone}) as c`);
  return r.rows[0]?.c ?? null;
}

/** Companies the background worker serves: only active and trial ones (paused, suspended, stopped and archived are skipped). */
export async function activeCompanyIds(db: Db = getDb()): Promise<string[]> {
  const rows = await db.select({ id: s.company.id }).from(s.company).where(and(inArray(s.company.status, ["active", "trial"]), eq(s.company.isDemo, false)));
  return rows.map((r) => r.id);
}
