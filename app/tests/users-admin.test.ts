import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO, OTHER_CO } from "./helpers";
import { getPool } from "../src/db/client";
import { resetPassword, updateUser } from "../src/lib/admin/users";

const app = appDb();
const owner = ownerDb();
const admin = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ('boss','B','b@x.test','admin',$1)`, [CO]);
  // Imported from GoHighLevel: no sign-in record, inactive.
  await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id, active) VALUES ('imp','I','i@x.test','agent',$1,false)`, [CO]);
  await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id, active) VALUES ('far','F','f@x.test','agent',$1,false)`, [OTHER_CO]);
});
afterAll(async () => {
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("setting passwords", () => {
  it("the first password for an imported user creates the sign-in record and switches them on", async () => {
    await resetPassword(admin, "imp", "a-long-password-1");
    const acc = await owner.pool.query(`SELECT provider_id, password IS NOT NULL AS has FROM account WHERE user_id = 'imp'`);
    expect(acc.rows).toEqual([{ provider_id: "credential", has: true }]);
    const u = await owner.pool.query(`SELECT active FROM "user" WHERE id = 'imp'`);
    expect(u.rows[0].active).toBe(true);
    await resetPassword(admin, "imp", "another-password-2");
    expect((await owner.pool.query(`SELECT count(*)::int n FROM account WHERE user_id = 'imp'`)).rows[0].n).toBe(1);
  });

  it("cannot touch a user of another company", async () => {
    await expect(resetPassword(admin, "far", "a-long-password-1")).rejects.toThrow(/not found/);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM account WHERE user_id = 'far'`)).rows[0].n).toBe(0);
  });
});

describe("editing an employee", () => {
  it("changes name, email and phone; refuses an email used anywhere else", async () => {
    await owner.pool.query(`INSERT INTO session (id, user_id, token, expires_at, company_id) VALUES ('s1','imp','t1', now() + interval '1 day', $1)`, [CO]).catch(() => {});
    await updateUser(admin, "imp", { role: "agent", active: true, name: " علياء ", email: "New@X.test", phone: "+971 50 111 2222" });
    expect((await owner.pool.query(`SELECT name, email, phone FROM "user" WHERE id='imp'`)).rows[0]).toEqual({ name: "علياء", email: "new@x.test", phone: "971501112222" });
    await expect(updateUser(admin, "imp", { role: "agent", active: true, email: "f@x.test" })).rejects.toThrow(/already/);
    await expect(updateUser(admin, "imp", { role: "agent", active: true, email: "bad" })).rejects.toThrow(/invalid/);
  });
});
