import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { seedDefaults } from "../src/db/seed-defaults";
import { mergeContacts } from "../src/lib/contacts/merge";

const app = appDb();
const owner = ownerDb();
const admin = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
let keep: string, dup: string, num: string;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await seedDefaults(owner.pool, CO, "ghl");
  for (const [id, role] of [["boss", "admin"], ["ali", "agent"]]) await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ($1,$1,$1||'@x.test',$2,$3)`, [id, role, CO]);
  [{ id: num }] = (await owner.pool.query(`INSERT INTO whatsapp_number (company_id, phone, label, type) VALUES ($1,'971500000001','CS','customer_service') RETURNING id`, [CO])).rows;
  [{ id: keep }] = (await owner.pool.query(`INSERT INTO contact (company_id, phone, name, custom) VALUES ($1,'971501110001','مريم','{"a":"keep","b":""}') RETURNING id`, [CO])).rows;
  [{ id: dup }] = (await owner.pool.query(`INSERT INTO contact (company_id, phone, name, email, owner_user_id, custom) VALUES ($1,'971501110002',NULL,'m@x.test','ali','{"a":"dup","b":"filled"}') RETURNING id`, [CO])).rows;
  for (const c of [keep, dup]) {
    const [{ id: cv }] = (await owner.pool.query(`INSERT INTO conversation (company_id, contact_id, number_id, unread_count) VALUES ($1,$2,$3,1) RETURNING id`, [CO, c, num])).rows;
    await owner.pool.query(`INSERT INTO message (company_id, conversation_id, direction, kind, body, status) VALUES ($1,$2,'in','text','hi','received')`, [CO, cv]);
  }
  const [{ id: t }] = (await owner.pool.query(`SELECT id FROM work_item_type WHERE key='complaint'`)).rows;
  await owner.pool.query(`INSERT INTO work_item (company_id, type_id, contact_id, stage) VALUES ($1,$2,$3,'new')`, [CO, t, dup]);
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("merging customers", () => {
  it("moves everything to the kept customer and fills only its blanks", async () => {
    await mergeContacts(admin, keep, dup);
    const [k] = (await owner.pool.query(`SELECT name, email, owner_user_id, custom FROM contact WHERE id=$1`, [keep])).rows;
    expect(k).toEqual({ name: "مريم", email: "m@x.test", owner_user_id: "ali", custom: { a: "keep", b: "filled" } });
    expect((await owner.pool.query(`SELECT count(*)::int n FROM contact`)).rows[0].n).toBe(1);
    const convs = (await owner.pool.query(`SELECT unread_count, (SELECT count(*)::int FROM message m WHERE m.conversation_id = c.id) AS msgs FROM conversation c`)).rows;
    // Two channels of one thread: each keeps the phone it is with, so a reply reaches the right one.
    expect(convs).toEqual([{ unread_count: 1, msgs: 1 }, { unread_count: 1, msgs: 1 }]);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM contact_phone WHERE contact_id = $1`, [keep])).rows[0].n).toBe(1);
    expect((await owner.pool.query(`SELECT contact_id FROM work_item`)).rows).toEqual([{ contact_id: keep }]);
  });
  it("only managers, never into itself", async () => {
    await expect(mergeContacts({ ...admin, userId: "ali", role: "agent" }, keep, dup)).rejects.toThrow();
    await expect(mergeContacts(admin, keep, keep)).rejects.toThrow();
  });
});
