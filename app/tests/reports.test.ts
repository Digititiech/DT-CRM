import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { seedDefaults } from "../src/db/seed-defaults";
import { reportData, auditEntries } from "../src/lib/reports/service";

const app = appDb();
const owner = ownerDb();
const admin = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
const agent = { kind: "user", userId: "ag", role: "agent", companyId: CO } as const;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await seedDefaults(owner.pool, CO, "ghl");
  await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ('boss','المدير','b@x.test','admin',$1), ('ag','سارة','a@x.test','agent',$1)`, [CO]);
  const [c] = (await owner.pool.query(`INSERT INTO contact (company_id, phone, name, owner_user_id) VALUES ($1,'971500000001','عميل','ag') RETURNING id`, [CO])).rows;
  const [t] = (await owner.pool.query(`SELECT id FROM work_item_type WHERE company_id=$1 AND key='complaint'`, [CO])).rows;
  const ins = (status: string, reason: string | null, kind: string, old = false) =>
    owner.pool.query(
      `INSERT INTO work_item (company_id, type_id, contact_id, stage, status, status_reason, assignee_user_id, data, created_at, updated_at)
       VALUES ($1,$2,$3,'new',$4,$5,'ag',$6, now() - make_interval(days => $7), now() - make_interval(days => $7))`,
      [CO, t.id, c.id, status, reason, JSON.stringify({ complaint_type: kind }), old ? 60 : 1],
    );
  await ins("open", null, "تأخير");
  await ins("open", null, "تأخير");
  await ins("lost", "السعر", "سلوك");
  await ins("lost", "السعر", "سلوك", true); // outside 30 days
  await owner.pool.query(`INSERT INTO audit_log (company_id, actor_user_id, entity, entity_id, action) VALUES ($1,'boss','contact','x','deleted'), ($1,'ag','task','y','created')`, [CO]);
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("reports", () => {
  it("counts requests, reasons and complaints inside the period", async () => {
    const r = await reportData(admin, 30);
    const complaint = r.byType.find((x) => x.created > 0)!;
    expect(complaint).toMatchObject({ created: 3, lost: 1, open_now: 2 });
    expect(r.reasons).toEqual([{ status: "lost", reason: "السعر", n: 1 }]);
    expect(r.complaints.find((x) => x.kind === "تأخير")).toMatchObject({ n: 2, open_now: 2 });
    expect(r.byEmployee.find((x) => x.name === "سارة")).toMatchObject({ open_now: 2, created: 3, lost: 1, customers: 1 });
    expect((await reportData(admin, 90)).reasons[0].n).toBe(2);
  });

  it("is for managers only", async () => {
    await expect(reportData(agent, 30)).rejects.toThrow(/not allowed/);
    await expect(auditEntries(agent)).rejects.toThrow(/not allowed/);
  });

  it("lists the audit log with filters", async () => {
    const all = await auditEntries(admin);
    expect(all.map((x) => x.entity)).toEqual(["task", "contact"]);
    expect((await auditEntries(admin, { entity: "contact" }))[0]).toMatchObject({ actor: "المدير", action: "deleted" });
    expect(await auditEntries(admin, { userId: "ag" })).toHaveLength(1);
    expect(await auditEntries(admin, { before: all[0].id })).toHaveLength(1);
  });
});
