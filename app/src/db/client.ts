import { Pool } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type Actor =
  | { kind: "user"; userId: string; role: "admin" | "manager" | "agent" }
  | { kind: "system" };

const globalForDb = globalThis as unknown as { __dtcrmPool?: Pool };

/** App connection pool. Connects as the restricted app role, so Row-Level Security applies. */
export function getPool(): Pool {
  if (!globalForDb.__dtcrmPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    globalForDb.__dtcrmPool = new Pool({ connectionString: url, max: 10 });
  }
  return globalForDb.__dtcrmPool;
}

export function getDb(): Db {
  return drizzle(getPool(), { schema });
}

/**
 * Every data access runs inside this: it sets the actor for the transaction so
 * Postgres RLS policies decide what the actor can see and change.
 */
export async function withActor<T>(actor: Actor, fn: (tx: Tx) => Promise<T>, db: Db = getDb()): Promise<T> {
  return db.transaction(async (tx) => {
    if (actor.kind === "system") {
      await tx.execute(sql`select set_config('app.role', 'system', true), set_config('app.user_id', '', true)`);
    } else {
      await tx.execute(
        sql`select set_config('app.role', ${actor.role}, true), set_config('app.user_id', ${actor.userId}, true)`,
      );
    }
    return fn(tx);
  });
}

export const withSystem = <T>(fn: (tx: Tx) => Promise<T>, db?: Db) => withActor({ kind: "system" }, fn, db);
