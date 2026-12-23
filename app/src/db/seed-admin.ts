/**
 * Creates the first admin account. Usage:
 *   ADMIN_EMAIL=... ADMIN_NAME=... ADMIN_PASSWORD=... npx tsx src/db/seed-admin.ts
 * The password is read from the environment and never logged.
 */
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";

async function main() {
  const { MIGRATION_DATABASE_URL: url, ADMIN_EMAIL: email, ADMIN_NAME: name, ADMIN_PASSWORD: password } = process.env;
  if (!url || !email || !name || !password) throw new Error("MIGRATION_DATABASE_URL, ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD are required");
  if (password.length < 10) throw new Error("ADMIN_PASSWORD must be at least 10 characters");
  const pool = new Pool({ connectionString: url, max: 1 });
  const id = randomUUID();
  const hash = await hashPassword(password);
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query(`INSERT INTO "user"(id, name, email, email_verified, role) VALUES ($1,$2,$3,true,'admin')`, [id, name, email.toLowerCase()]);
    await c.query(`INSERT INTO account(id, account_id, provider_id, user_id, password) VALUES ($1,$2,'credential',$2,$3)`, [randomUUID(), id, hash]);
    await c.query("COMMIT");
    console.log(`admin created: ${email}`);
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
    await pool.end();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
