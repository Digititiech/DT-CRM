/**
 * Creates the first admin account. Usage:
 *   ADMIN_EMAIL=... ADMIN_NAME=... ADMIN_PASSWORD=... npx tsx src/db/seed-admin.ts
 * The password is read from the environment and never logged.
 * If the email already exists, the account is made an active admin and its
 * password is reset (so this doubles as "I'm locked out").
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
    const found = await c.query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1`, [email.toLowerCase()]);
    const userId = found.rows[0]?.id ?? id;
    if (found.rows[0]) {
      await c.query(`UPDATE "user" SET role = 'admin', active = true WHERE id = $1`, [userId]);
    } else {
      await c.query(`INSERT INTO "user"(id, name, email, email_verified, role) VALUES ($1,$2,$3,true,'admin')`, [userId, name, email.toLowerCase()]);
    }
    const upd = await c.query(`UPDATE account SET password = $2 WHERE user_id = $1 AND provider_id = 'credential'`, [userId, hash]);
    if (!upd.rowCount)
      await c.query(`INSERT INTO account(id, account_id, provider_id, user_id, password) VALUES ($1,$2,'credential',$2,$3)`, [randomUUID(), userId, hash]);
    await c.query(`DELETE FROM session WHERE user_id = $1`, [userId]);
    await c.query("COMMIT");
    console.log(found.rows[0] ? `admin password reset: ${email}` : `admin created: ${email}`);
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
