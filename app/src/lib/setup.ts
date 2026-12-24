import { randomUUID, timingSafeEqual, createHash } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import type { Pool } from "pg";
import { getPool } from "@/db/client";

/**
 * First-run setup: while no platform admin exists, whoever knows SETUP_TOKEN
 * (written on the server when it was installed) can create the first one.
 * After that the page closes itself for good.
 */
export async function needsSetup(pool: Pool = getPool()) {
  if (!process.env.SETUP_TOKEN) return false;
  const r = await pool.query(`SELECT 1 FROM "user" WHERE platform_role IS NOT NULL LIMIT 1`);
  return r.rowCount === 0;
}

const same = (a: string, b: string) => {
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(a), h(b));
};

export class SetupError extends Error {}

export async function createFirstPlatformAdmin(v: { code: string; name: string; email: string; password: string }, pool: Pool = getPool()) {
  const token = process.env.SETUP_TOKEN;
  if (!token || token.length < 12) throw new SetupError("setup is off");
  if (!same(v.code.trim(), token)) throw new SetupError("wrong code");
  const name = v.name.trim(), email = v.email.trim().toLowerCase();
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new SetupError("name and a valid email are required");
  if (v.password.length < 12) throw new SetupError("password must be at least 12 characters");
  const hash = await hashPassword(v.password);
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query(`SELECT pg_advisory_xact_lock(42001)`);
    const done = await c.query(`SELECT 1 FROM "user" WHERE platform_role IS NOT NULL LIMIT 1`);
    if (done.rowCount) throw new SetupError("already set up");
    const id = randomUUID();
    await c.query(
      `INSERT INTO "user" (id, name, email, email_verified, role, company_id, platform_role) VALUES ($1,$2,$3,true,'admin',NULL,'admin')`,
      [id, name, email],
    );
    await c.query(`INSERT INTO account (id, account_id, provider_id, user_id, password) VALUES ($1,$2,'credential',$2,$3)`, [randomUUID(), id, hash]);
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
