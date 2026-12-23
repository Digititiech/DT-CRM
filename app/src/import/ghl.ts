/**
 * CLI: import GoHighLevel data into DT-CRM (read-only on GoHighLevel).
 *
 *   npx tsx src/import/ghl.ts --steps users,contacts,opportunities,messages [--since 2026-01-01]
 *
 * Needs GHL_PRIVATE_TOKEN, GHL_LOCATION_ID and MIGRATION_DATABASE_URL (owner role,
 * bypasses RLS) in the environment. The token is never printed.
 */
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/db/schema";
import type { Db } from "@/db/client";
import { GhlClient } from "./ghl-client";
import { importContacts, importMessages, importOpportunities, importUsers, loadFieldNames } from "./ghl-import";

const ALL = ["users", "contacts", "opportunities", "messages"] as const;

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const token = process.env.GHL_PRIVATE_TOKEN;
  const locationId = process.env.GHL_LOCATION_ID;
  const dbUrl = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!token || !locationId || !dbUrl) {
    console.error("Missing GHL_PRIVATE_TOKEN, GHL_LOCATION_ID or MIGRATION_DATABASE_URL in the environment.");
    process.exit(2);
  }
  const steps = (arg("steps") ?? ALL.join(",")).split(",").map((x) => x.trim());
  const bad = steps.filter((x) => !(ALL as readonly string[]).includes(x));
  if (bad.length) {
    console.error(`Unknown step(s): ${bad.join(", ")}. Use: ${ALL.join(",")}`);
    process.exit(2);
  }

  const pool = new Pool({ connectionString: dbUrl, max: 4 });
  const db = drizzle(pool, { schema }) as unknown as Db;
  const ghl = new GhlClient(token, locationId);
  const log = (m: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);
  const t0 = Date.now();
  try {
    const needsFields = steps.includes("contacts") || steps.includes("opportunities");
    const fieldNames = needsFields ? await loadFieldNames(ghl) : new Map<string, string>();
    if (needsFields) log(`custom fields: ${fieldNames.size}`);
    const report: Record<string, unknown> = {};
    if (steps.includes("users")) report.users = await importUsers(db, ghl, log);
    if (steps.includes("contacts")) report.contacts = await importContacts(db, ghl, fieldNames, log);
    if (steps.includes("opportunities")) report.opportunities = await importOpportunities(db, ghl, fieldNames, log);
    if (steps.includes("messages")) report.messages = await importMessages(db, ghl, log, { since: arg("since") });
    log(`done in ${Math.round((Date.now() - t0) / 1000)}s`);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(String(e instanceof Error ? e.message : e).replace(/Bearer\s+\S+/g, "Bearer ***"));
  process.exit(1);
});
