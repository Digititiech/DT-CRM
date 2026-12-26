import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { seedDefaults } from "../src/db/seed-defaults";
import { reassignAll, workloadOf } from "../src/lib/admin/reassign";

const app = appDb();
const owner = ownerDb();
const admin = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await seedDefaults(owner.pool, CO, "ghl");
  for (const [id, role, active] of [["boss", "admin", true], ["leaver", "agent", true], ["sara", "agent", true], ["old", "agent", false]] as const)
    await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id, active) VALUES ($1,$1,$1||'@x.test',$2,$3,$4)`, [id, role, CO, active]);
  const [{ id: c1 }] = (await owner.pool.query(`INSERT INTO contact (company_id, phone, owner_user_id) VALUES ($1,'9715011','leaver') RETURNING id`, [CO])).rows;
  await owner.pool.query(`INSERT INTO contact (company_id, phone, owner_user_id) VALUES ($1,'9715012','leaver')`, [CO]);
  const [{ id: t }] = (await owner.pool.query(`SELECT id FROM work_item_type WHERE key='sales_request'`)).rows;
  await owner.pool.query(`INSERT INTO work_item (company_id, type_id, contact_id, stage, assignee_user_id) VALUES ($1,$2,$3,'new_orders','leaver'), ($1,$2,$3,'new_orders','leaver')`, [CO, t, c1]);
  await owner.pool.query(`UPDATE work_item SET status='won' WHERE ctid = (SELECT ctid FROM work_item LIMIT 1)`);
  await owner.pool.query(`INSERT INTO task (company_id, title, assignee_user_id, created_by_user_id) VALUES ($1,'call','leaver','boss')`, [CO]);
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("bulk reassignment", () => {
  it("moves customers, open requests and open tasks, logs each customer, tells the new owner", async () => {
    expect(await workloadOf(admin, "leaver")).toEqual({ contacts: 2, items: 1, tasks: 1, numbers: 0 });
    const done = await reassignAll(admin, "leaver", "sara", { contacts: true, items: true, tasks: true, numbers: true });
    expect(done).toEqual({ contacts: 2, items: 1, tasks: 1, numbers: 0 });
    expect(await workloadOf(admin, "leaver")).toEqual({ contacts: 0, items: 0, tasks: 0, numbers: 0 });
    expect((await owner.pool.query(`SELECT count(*)::int n FROM audit_log WHERE action='owner_assigned' AND data->>'reason'='bulk_reassign'`)).rows[0].n).toBe(2);
    expect((await owner.pool.query(`SELECT user_id FROM notification WHERE kind='bulk_assigned'`)).rows).toEqual([{ user_id: "sara" }]);
    expect((await owner.pool.query(`SELECT assignee_user_id FROM work_item WHERE status='won'`)).rows).toEqual([{ assignee_user_id: "leaver" }]); // closed history unchanged
  });
  it("to nobody puts customers in the queue; refuses inactive targets and employees", async () => {
    await expect(reassignAll(admin, "leaver", "old", { contacts: true, items: false, tasks: false, numbers: false })).rejects.toThrow(/inactive/);
    await expect(reassignAll({ ...admin, userId: "sara", role: "agent" }, "leaver", "sara", { contacts: true, items: false, tasks: false, numbers: false })).rejects.toThrow();
    await reassignAll(admin, "leaver", null, { contacts: true, items: false, tasks: false, numbers: false });
    expect((await owner.pool.query(`SELECT count(*)::int n FROM contact WHERE owner_user_id IS NULL`)).rows[0].n).toBe(2);
  });
});
