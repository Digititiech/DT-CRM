/**
 * Runs migrations as the database owner (MIGRATION_DATABASE_URL), then lets the
 * restricted app role log in with APP_DB_PASSWORD so the app runs under RLS.
 */
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import path from "node:path";
import { seedAllCompanies } from "./seed-defaults";

export async function runMigrations(url: string, appPassword?: string) {
  const pool = new Pool({ connectionString: url, max: 1 });
  try {
    // A statement from the app running for over 30 minutes is stuck (it would also block
    // this migration's index builds). Cancelling rolls it back; nothing half-done is kept.
    const stuck = await pool.query(
      `SELECT pid, now() - query_start AS running_for, left(regexp_replace(query, '\\s+', ' ', 'g'), 160) AS query, pg_cancel_backend(pid) AS cancelled
       FROM pg_stat_activity WHERE usename = 'dtcrm_app' AND state = 'active' AND query_start < now() - interval '30 minutes'`,
    );
    for (const r of stuck.rows) console.log(`cancelled stuck query: pid=${r.pid} for=${JSON.stringify(r.running_for)} ok=${r.cancelled} ${r.query}`);
    if (stuck.rows.length) await new Promise((r) => setTimeout(r, 5000));
    await migrate(drizzle(pool), { migrationsFolder: path.join(process.cwd(), "drizzle") });
    await seedAllCompanies(pool);
    // Diagnostics in the deploy log: anything that has been running for over a minute.
    const busy = await pool.query(
      `SELECT pid, usename, state, now() - query_start AS running_for, left(regexp_replace(query, '\\s+', ' ', 'g'), 200) AS query
       FROM pg_stat_activity WHERE state <> 'idle' AND pid <> pg_backend_pid() AND query_start < now() - interval '1 minute' ORDER BY query_start LIMIT 5`,
    );
    for (const r of busy.rows) console.log(`long-running: pid=${r.pid} user=${r.usename} state=${r.state} for=${JSON.stringify(r.running_for)} ${r.query}`);
    if (appPassword) {
      const client = await pool.connect();
      try {
        await client.query(`ALTER ROLE dtcrm_app WITH LOGIN PASSWORD ${client.escapeLiteral(appPassword)}`);
      } finally {
        client.release();
      }
    }
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && process.argv[1].endsWith("migrate.ts")) {
  const url = process.env.MIGRATION_DATABASE_URL;
  if (!url) throw new Error("MIGRATION_DATABASE_URL is not set");
  runMigrations(url, process.env.APP_DB_PASSWORD)
    .then(() => console.log("migrations applied"))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
