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
    await migrate(drizzle(pool), { migrationsFolder: path.join(process.cwd(), "drizzle") });
    await seedAllCompanies(pool);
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
