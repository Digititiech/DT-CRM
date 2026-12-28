/**
 * Bootstrap accounts from the command line (runs as the database owner).
 *
 *   Company admin:  ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD=… COMPANY_SLUG=etmam [COMPANY_NAME="…"]
 *                   → creates the company if it does not exist, with its default types.
 *   Platform admin: ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD=… PLATFORM=1
 *
 * If the email already exists, the account is re-activated and its password
 * reset (so this doubles as "I'm locked out"). The password is never logged.
 */
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { seedDefaults } from "./seed-defaults";

async function main() {
  const env = process.env;
  const { MIGRATION_DATABASE_URL: url, ADMIN_EMAIL: email, ADMIN_NAME: name, ADMIN_PASSWORD: password } = env;
  if (!url || !email || !name || !password) throw new Error("MIGRATION_DATABASE_URL, ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD are required");
  if (password.length < 10) throw new Error("ADMIN_PASSWORD must be at least 10 characters");
  const platform = env.PLATFORM === "1";
  const slug = (env.COMPANY_SLUG ?? (platform ? "" : "default")).trim().toLowerCase();
  const pool = new Pool({ connectionString: url, max: 1 });
  const hash = await hashPassword(password);
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    let companyId: string | null = null;
    if (slug) {
      const found = await c.query<{ id: string }>(`SELECT id FROM company WHERE slug = $1`, [slug]);
      companyId = found.rows[0]?.id ?? null;
      if (!companyId) {
        const made = await c.query<{ id: string }>(`INSERT INTO company (name, slug) VALUES ($1, $2) RETURNING id`, [env.COMPANY_NAME || slug, slug]);
        companyId = made.rows[0].id;
        console.log(`company created: ${slug}`);
      }
    }
    const found = await c.query<{ id: string }>(`SELECT id FROM "user" WHERE email = $1 AND login_user_id IS NULL`, [email.toLowerCase()]);
    const userId = found.rows[0]?.id ?? randomUUID();
    if (found.rows[0]) {
      await c.query(
        `UPDATE "user" SET active = true, role = 'admin', company_id = coalesce($2, company_id), platform_role = CASE WHEN $3 THEN 'admin' ELSE platform_role END WHERE id = $1`,
        [userId, companyId, platform],
      );
    } else {
      await c.query(
        `INSERT INTO "user" (id, name, email, email_verified, role, company_id, platform_role) VALUES ($1,$2,$3,true,'admin',$4,$5)`,
        [userId, name, email.toLowerCase(), companyId, platform ? "admin" : null],
      );
    }
    const upd = await c.query(`UPDATE account SET password = $2 WHERE user_id = $1 AND provider_id = 'credential'`, [userId, hash]);
    if (!upd.rowCount)
      await c.query(`INSERT INTO account (id, account_id, provider_id, user_id, password) VALUES ($1,$2,'credential',$2,$3)`, [randomUUID(), userId, hash]);
    await c.query(`DELETE FROM session WHERE user_id = $1`, [userId]);
    await c.query("COMMIT");
    if (companyId) await seedDefaults(pool, companyId, "ghl"); // dev data is built on the GoHighLevel client
    console.log(`${found.rows[0] ? "admin password reset" : "admin created"}: ${email}${platform ? " (platform admin)" : ""}${slug ? ` · company ${slug}` : ""}`);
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
