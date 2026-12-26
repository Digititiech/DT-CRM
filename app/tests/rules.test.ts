import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { seedDefaults } from "../src/db/seed-defaults";
import { getPool } from "../src/db/client";
import { listContactsPage } from "../src/lib/contacts/list";
import { decodeRules, encodeRules, fieldValues, type RuleSet } from "../src/lib/contacts/rules";
import { withActor } from "../src/db/client";

const owner = ownerDb();
const app = appDb();
const boss = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
const names = async (rs: RuleSet) => (await listContactsPage(boss, { rules: encodeRules(rs), sort: "name" })).rows.map((r) => r.name);

beforeAll(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await seedDefaults(owner.pool, CO, "ghl");
  await owner.pool.query(`INSERT INTO "user" (id, company_id, name, email, role) VALUES ('boss',$1,'المدير','b@x.t','admin'), ('ali',$1,'علي','a@x.t','agent')`, [CO]);
  const ins = (name: string, phone: string, extra = "") =>
    owner.pool.query(`INSERT INTO contact (company_id, phone, name, owner_user_id, custom, created_at, last_activity_at) VALUES ($1,$2,$3,${extra}) RETURNING id`, [CO, phone, name]);
  const { rows: [a] } = await ins("أحمد", "971500000001", `'ali', '{"city":"العين","budget":"5000","needs":["maid","driver"],"visa_end":"2027-01-10"}', now() - interval '40 days', now() - interval '2 days'`);
  const { rows: [b] } = await ins("بدر", "971500000002", `null, '{"city":"دبي","budget":"1500","needs":["cook"]}', now(), now() - interval '60 days'`);
  await ins("جمال", "971500000003", `null, '{}', now() - interval '400 days', null`);
  const { rows: [t] } = await owner.pool.query(`SELECT id FROM work_item_type WHERE company_id=$1 AND key='sales_request'`, [CO]);
  await owner.pool.query(`INSERT INTO work_item (company_id, type_id, contact_id, stage, status, assignee_user_id) VALUES ($1,$2,$3,'new','open','ali'), ($1,$2,$4,'new','lost',null)`, [CO, t.id, a.id, b.id]);
  const { rows: [n] } = await owner.pool.query(`INSERT INTO whatsapp_number (company_id, label, type, status) VALUES ($1,'مبيعات','sales','connected') RETURNING id`, [CO]);
  const { rows: [cv] } = await owner.pool.query(`INSERT INTO conversation (company_id, contact_id, number_id, unread_count) VALUES ($1,$2,$3,1) RETURNING id`, [CO, a.id, n.id]);
  await owner.pool.query(`INSERT INTO message (company_id, conversation_id, direction, kind, body, status) VALUES ($1,$2,'in','text','hi','received')`, [CO, cv.id]);
  // Cards and messages touch last activity; set it as the test means it.
  await owner.pool.query(`UPDATE contact SET last_activity_at = CASE name WHEN 'أحمد' THEN now() - interval '2 days' WHEN 'بدر' THEN now() - interval '60 days' ELSE NULL END`);
});
afterAll(async () => {
  await owner.pool.end();
  await app.pool.end();
  await getPool().end().catch(() => undefined);
});

describe("advanced customer rules", () => {
  it("round-trips through the address", () => {
    const rs: RuleSet = { m: "any", r: [{ f: "name", op: "contains", v: "أ" }] };
    expect(decodeRules(encodeRules(rs))).toEqual(rs);
    expect(decodeRules("not-base64!")).toBeNull();
  });
  it("customer, custom fields, cards, chats; all and any", async () => {
    expect(await names({ m: "all", r: [{ f: "owner", op: "empty" }] })).toEqual(["بدر", "جمال"]);
    expect(await names({ m: "all", r: [{ f: "field.city", op: "is", v: "العين" }] })).toEqual(["أحمد"]);
    expect(await names({ m: "all", r: [{ f: "field.budget", op: "gt", v: "2000" }] })).toEqual(["أحمد"]);
    expect(await names({ m: "all", r: [{ f: "field.needs", op: "has", v: "cook" }] })).toEqual(["بدر"]);
    expect(await names({ m: "all", r: [{ f: "field.visa_end", op: "before", v: "2027-02-01" }] })).toEqual(["أحمد"]);
    expect(await names({ m: "all", r: [{ f: "card", op: "open", v: "sales_request" }] })).toEqual(["أحمد"]);
    expect(await names({ m: "all", r: [{ f: "card", op: "lost", v: "" }] })).toEqual(["بدر"]);
    expect(await names({ m: "all", r: [{ f: "card", op: "none", v: "" }] })).toEqual(["جمال"]);
    expect(await names({ m: "all", r: [{ f: "waiting", op: "yes" }] })).toEqual(["أحمد"]);
    expect(await names({ m: "all", r: [{ f: "activity", op: "older", v: "30" }] })).toEqual(["بدر", "جمال"]);
    expect(await names({ m: "any", r: [{ f: "field.city", op: "is", v: "دبي" }, { f: "created", op: "older", v: "365" }] })).toEqual(["بدر", "جمال"]);
    expect(await names({ m: "all", r: [{ f: "unknown", op: "x" }] })).toEqual(["أحمد", "بدر", "جمال"]);
  });
  it("lists the values customers have in a field, most used first", async () => {
    await owner.pool.query(`UPDATE contact SET source = CASE WHEN name = 'أحمد' THEN 'Facebook' ELSE 'Google' END WHERE company_id=$1`, [CO]);
    await owner.pool.query(`UPDATE contact SET source = 'Facebook' WHERE company_id=$1 AND name = 'بدر'`, [CO]);
    const src = await withActor(boss, (tx) => fieldValues(tx as never, "source"));
    expect(src[0]).toEqual({ value: "Facebook", n: 2 });
    const needs = await withActor(boss, (tx) => fieldValues(tx as never, "field.needs"));
    expect(needs.map((x) => x.value).sort()).toEqual(["cook", "driver", "maid"]);
    const city = await withActor(boss, (tx) => fieldValues(tx as never, "field.city"));
    expect(city.map((x) => x.value)).toContain("دبي");
    expect(await names({ m: "all", r: [{ f: "source", op: "is", v: "Facebook" }] })).toEqual(expect.arrayContaining(["أحمد", "بدر"]));
    expect(await withActor(boss, (tx) => fieldValues(tx as never, "bogus"))).toEqual([]);
  });
});
