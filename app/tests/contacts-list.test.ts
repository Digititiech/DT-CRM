import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { contactCounts, exportContactsCsv, listContactsPage } from "../src/lib/contacts/list";
import { contactTimeline, deleteContactData, setArchived, setDnd } from "../src/lib/contacts/profile";

const app = appDb();
const owner = ownerDb();
const ali = { kind: "user", userId: "ali", role: "agent", companyId: CO } as const;
const boss = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
const mgr = { kind: "user", userId: "mgr", role: "manager", companyId: CO } as const;
let a1: string, a2: string, free: string;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  for (const [id, role] of [["ali", "agent"], ["boss", "admin"], ["mgr", "manager"]])
    await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ($1,$1,$1||'@x.test',$2,$3)`, [id, role, CO]);
  const ins = async (phone: string, name: string, o: string | null, days: number) =>
    (await owner.pool.query(`INSERT INTO contact (company_id, phone, name, owner_user_id, last_activity_at) VALUES ($1,$2,$3,$4, now() - make_interval(days => $5)) RETURNING id`, [CO, phone, name, o, days])).rows[0].id as string;
  a1 = await ins("971500000001", "Mariam", "ali", 1);
  a2 = await ins("971500000002", "=HYPERLINK(evil)", "ali", 200);
  free = await ins("971500000003", "Nobody", null, 3);
  const [tg] = (await owner.pool.query(`INSERT INTO tag (company_id, name) VALUES ($1,'VIP') RETURNING id`, [CO])).rows;
  await owner.pool.query(`INSERT INTO contact_tag (company_id, contact_id, tag_id) VALUES ($1,$2,$3)`, [CO, a1, tg.id]);
});
afterAll(async () => {
  await app.pool.end();
  await owner.pool.end();
});

describe("customer list", () => {
  it("agents only see their own customers; views and counts follow", async () => {
    const r = await listContactsPage(ali, { view: "all" });
    expect(r.total).toBe(2);
    expect(r.rows.map((x) => x.id)).toEqual([a1, a2]); // most recent activity first
    expect(r.rows[0].tags).toEqual(["VIP"]);
    expect((await contactCounts(boss)).unowned).toBe(1);
    expect((await listContactsPage(boss, { view: "unowned" })).rows.map((x) => x.id)).toEqual([free]);
  });

  it("filters by search, tag text, activity window, and pages", async () => {
    expect((await listContactsPage(boss, { q: "vip" })).rows.map((x) => x.id)).toEqual([a1]);
    expect((await listContactsPage(boss, { q: "0000003" })).rows.map((x) => x.id)).toEqual([free]);
    expect((await listContactsPage(boss, { activeDays: 30 })).total).toBe(2);
    const p2 = await listContactsPage(boss, { size: 10, page: 2 });
    expect(p2.rows).toHaveLength(0);
    expect(p2.pages).toBe(1);
  });

  it("archived customers leave the normal views", async () => {
    await setArchived(boss, free, true);
    expect((await listContactsPage(boss, { view: "all" })).total).toBe(2);
    expect((await listContactsPage(boss, { view: "archived" })).rows.map((x) => x.id)).toEqual([free]);
  });

  it("export neutralises spreadsheet formulas", async () => {
    const csv = await exportContactsCsv(boss, { view: "all" }, () => "");
    expect(csv).toContain(`"'=HYPERLINK(evil)"`);
  });
});

describe("customer profile", () => {
  it("do-not-disturb is recorded with its time and shows in history", async () => {
    await setDnd(ali, a1, true);
    const r = await owner.pool.query(`SELECT dnd, dnd_at IS NOT NULL AS stamped FROM contact WHERE id=$1`, [a1]);
    expect(r.rows[0]).toEqual({ dnd: true, stamped: true });
    const h = await contactTimeline(boss, a1);
    expect(h.map((x) => x.key)).toContain("audit.dnd_on");
  });

  it("data deletion needs the number typed, and only an admin can do it", async () => {
    await expect(deleteContactData(boss, a1, "123")).rejects.toThrow(/does not match/);
    await expect(deleteContactData(mgr, a1, "971500000001")).rejects.toThrow(/admin/);
    await deleteContactData(boss, a1, "+971 50 000 0001");
    expect((await owner.pool.query(`SELECT 1 FROM contact WHERE id=$1`, [a1])).rowCount).toBe(0);
  });
});
