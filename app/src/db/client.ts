import { AsyncLocalStorage } from "node:async_hooks";
import { Pool } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Who is acting, and in which company. Every query runs for exactly one company;
 * RLS hides every other company's rows.
 */
export type Actor =
  | { kind: "user"; userId: string; role: "admin" | "manager" | "agent"; companyId: string; seeAll?: boolean; teamTasks?: boolean; allChats?: boolean }
  | { kind: "system"; companyId: string };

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
 * A flow step runs in one transaction with its log and its place in the flow. Services open their
 * own transactions through withActor, so inside a step the same company's system work joins the
 * step's transaction: either everything is saved or nothing is.
 */
const step = new AsyncLocalStorage<{ tx: Tx; companyId: string; depth: number }>();
export const insideStep = <T>(tx: Tx, companyId: string, depth: number, fn: () => Promise<T>) => step.run({ tx, companyId, depth }, fn);
/** How many flows led to the current change (0 outside flows), so flows can't start each other forever. */
export const stepDepth = () => step.getStore()?.depth ?? 0;

/**
 * Every data access runs inside this: it sets the actor for the transaction so
 * Postgres RLS policies decide what the actor can see and change.
 */
export async function withActor<T>(actor: Actor, fn: (tx: Tx) => Promise<T>, database?: Db): Promise<T> {
  if (!actor.companyId) throw new Error("actor has no company");
  const j = step.getStore();
  if (j && actor.kind === "system" && actor.companyId === j.companyId) return j.tx.transaction((tx) => fn(tx));
  return (database ?? getDb()).transaction(async (tx) => {
    const role = actor.kind === "system" ? "system" : actor.role;
    const uid = actor.kind === "system" ? "" : actor.userId;
    const seeAll = actor.kind === "user" && actor.seeAll ? "1" : "";
    const teamTasks = actor.kind === "user" && actor.teamTasks ? "1" : "";
    const allChats = actor.kind === "user" && actor.allChats ? "1" : "";
    await tx.execute(
      sql`select set_config('app.role', ${role}, true), set_config('app.user_id', ${uid}, true),
                 set_config('app.company_id', ${actor.companyId}, true), set_config('app.see_all', ${seeAll}, true), set_config('app.team_tasks', ${teamTasks}, true),
                 set_config('app.all_chats', ${allChats}, true)`,
    );
    return fn(tx);
  });
}

export const withSystem = <T>(companyId: string, fn: (tx: Tx) => Promise<T>, db?: Db) =>
  withActor({ kind: "system", companyId }, fn, db);
