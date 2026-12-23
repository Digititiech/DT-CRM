import { Client } from "pg";
import { runMigrations } from "../src/db/migrate";
import { adminUrl, ownerUrl } from "./urls";

/** Fresh test database per run (needs a Postgres superuser at TEST_PG_ADMIN_URL). */
export default async function setup() {
  const c = new Client({ connectionString: adminUrl });
  await c.connect();
  await c.query("DROP DATABASE IF EXISTS dtcrm_test WITH (FORCE)");
  await c.query("CREATE DATABASE dtcrm_test");
  await c.end();
  await runMigrations(ownerUrl, "test-app-password");
}
