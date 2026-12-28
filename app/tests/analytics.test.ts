import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { seedDefaults } from "../src/db/seed-defaults";
import { getPool } from "../src/db/client";
import { conversationReport, customerReport, overviewReport, rangeFrom, teamReport, workflowReport } from "../src/lib/reports/analytics";

const owner = ownerDb();
const app = appDb();
const boss = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
const NOW = new Date("2026-12-26T08:00:00Z"); // 12:00 Dubai

beforeAll(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await seedDefaults(owner.pool, CO, "ghl");
  await owner.pool.query(`INSERT INTO "user" (id, company_id, name, email, role) VALUES ('boss',$1,'المدير','b@x.t','admin'), ('ali',$1,'علي','a@x.t','agent')`, [CO]);
  const { rows: [n] } = await owner.pool.query(`INSERT INTO whatsapp_number (company_id, label, type, status) VALUES ($1,'مبيعات','sales','connected') RETURNING id`, [CO]);
  const { rows: [c] } = await owner.pool.query(`INSERT INTO contact (company_id, phone, name, owner_user_id, created_at) VALUES ($1,'971500000001','سارة','ali','2026-12-25T06:00:00Z') RETURNING id`, [CO]);
  const { rows: [cv] } = await owner.pool.query(`INSERT INTO conversation (company_id, contact_id, number_id, last_message_at) VALUES ($1,$2,$3,'2026-12-25T07:30:00Z') RETURNING id`, [CO, c.id, n.id]);
  // Customer writes at 10:00 and 10:01 Dubai, Ali answers at 10:20: one wait of 20 minutes.
  await owner.pool.query(`INSERT INTO message (company_id, conversation_id, direction, kind, body, status, created_at) VALUES ($1,$2,'in','text','hi','received','2026-12-25T06:00:00Z'), ($1,$2,'in','text','?','received','2026-12-25T06:01:00Z')`, [CO, cv.id]);
  await owner.pool.query(`INSERT INTO message (company_id, conversation_id, direction, kind, body, status, sent_by_user_id, created_at) VALUES ($1,$2,'out','text','ok','sent','ali','2026-12-25T06:20:00Z')`, [CO, cv.id]);
  const { rows: [t] } = await owner.pool.query(`SELECT id FROM work_item_type WHERE company_id=$1 AND key='sales_request'`, [CO]);
  await owner.pool.query(`INSERT INTO work_item (company_id, type_id, contact_id, stage, status, status_reason, assignee_user_id, created_at, closed_at) VALUES
    ($1,$2,$3,'new','won',null,'ali','2026-12-20T06:00:00Z','2026-12-25T06:00:00Z'),
    ($1,$2,$3,'new','lost','السعر — غالي','ali','2026-12-24T06:00:00Z','2026-12-25T06:00:00Z'),
    ($1,$2,$3,'new','open',null,'ali','2026-12-25T06:00:00Z',null)`, [CO, t.id, c.id]);
});
afterAll(async () => {
  await owner.pool.end();
  await app.pool.end();
  await getPool().end().catch(() => undefined);
});

describe("reports", () => {
  it("periods are Dubai days; custom ranges include the end day", () => {
    expect(rangeFrom({ range: "today" }, NOW)).toMatchObject({ from: new Date("2026-12-25T20:00:00Z"), to: new Date("2026-12-26T20:00:00Z") });
    expect(rangeFrom({ range: "yesterday" }, NOW)).toEqual({ key: "yesterday", from: new Date("2026-12-24T20:00:00Z"), to: new Date("2026-12-25T20:00:00Z") });
    expect(rangeFrom({ from: "2026-12-01", to: "2026-12-01" }, NOW)).toMatchObject({ key: "custom", from: new Date("2026-11-30T20:00:00Z"), to: new Date("2026-12-01T20:00:00Z") });
    expect(rangeFrom({ range: "lastmonth" }, NOW).from).toEqual(new Date("2026-10-31T20:00:00Z"));
  });

  it("overview, workflows, customers, conversations and team agree", async () => {
    const f = { ...rangeFrom({ range: "7d" }, NOW), employee: null };
    const o = await overviewReport(boss, f);
    expect(o.now).toMatchObject({ new_customers: 1, inbound: 2, outbound: 1, created: 3, won: 1, lost: 1, first_reply_min: 20 });
    expect(o.trend.customers).toHaveLength(7);
    const w = await workflowReport(boss, { ...f, typeKey: "sales_request" });
    expect(w.byType[0]).toMatchObject({ key: "sales_request", won: 1, lost: 1, open_now: 1 });
    expect(w.reasons).toEqual([{ status: "lost", reason: "السعر", n: 1 }]);
    expect(w.byEmployee.find((e) => e.id === "ali")).toMatchObject({ won: 1, lost: 1, open_now: 1 });
    const c = await customerReport(boss, f);
    expect(c.totals).toMatchObject({ total: 1, unowned: 0 });
    const cv = await conversationReport(boss, f);
    expect(cv.reply).toMatchObject({ median: 20, n: 1, buckets: [0, 1, 0, 0, 0] });
    expect(cv.byNumber[0]).toMatchObject({ inb: 2, outb: 1, customers: 1 });
    const team = await teamReport(boss, f);
    expect(team.find((p) => p.id === "ali")).toMatchObject({ sent: 1, chats: 1, won: 1, reply: 20 });
    // Filtering by another employee empties the workflow figures.
    expect((await overviewReport(boss, { ...f, employee: "boss" })).now).toMatchObject({ won: 0, new_customers: 0 });
  });
});
