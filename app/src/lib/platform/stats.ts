import { sql } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import * as s from "@/db/schema";
import { canPlatform, type PlatformActor, type PlatformPerm } from "./staff";

/** Runs cross-company reads for the platform console (the database functions require this mark). */
async function asPlatform<T>(by: PlatformActor, perm: PlatformPerm, db: Db, fn: (tx: Parameters<Parameters<Db["transaction"]>[0]>[0]) => Promise<T>) {
  if (!canPlatform(by, perm)) throw new Error("forbidden");
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.platform', '1', true)`);
    return fn(tx);
  });
}

export type CompanyStats = { company_id: string; users: number; active_users: number; contacts: number; numbers: number; numbers_connected: number; numbers_down: number; open_cards: number; messages_30d: number; last_login: Date | null };

/** Every company with its usage figures, for the console's lists and reports. */
export async function companiesWithStats(by: PlatformActor, db: Db = getDb(), perm: PlatformPerm = "companies.view") {
  return asPlatform(by, perm, db, async (tx) => {
    // The platform's own CRM is not a subscriber: it never appears in tenant lists or totals.
    const companies = (await tx.select().from(s.company).orderBy(s.company.name)).filter((c) => !c.isOperator && !c.isDemo);
    const stats = (await tx.execute<CompanyStats>(sql`select * from app.platform_company_stats()`)).rows;
    const by_id = new Map(stats.map((x) => [x.company_id, x]));
    return companies.map((c) => ({ ...c, stats: by_id.get(c.id) ?? null }));
  });
}

export async function platformAudit(by: PlatformActor, before: number | null, db: Db = getDb()) {
  return asPlatform(by, "audit", db, async (tx) =>
    (await tx.execute<{ id: number; at: Date; company_id: string | null; actor_user_id: string | null; action: string; entity_id: string; data: Record<string, unknown> }>(sql`select * from app.platform_audit(100, ${before}::bigint)`)).rows,
  );
}
