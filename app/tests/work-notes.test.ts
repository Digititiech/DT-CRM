import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { seedDefaults } from "../src/db/seed-defaults";
import { addNote, findMentions, listNotes } from "../src/lib/work/notes";
import { boardView, openCountsByType } from "../src/lib/work/board";

const app = appDb();
const owner = ownerDb();
const ali = { kind: "user", userId: "ali", role: "agent", companyId: CO } as const;
const sara = { kind: "user", userId: "sara", role: "agent", companyId: CO } as const;
const boss = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
let item: string;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await seedDefaults(owner.pool, CO, "ghl");
  for (const [id, n, role] of [["ali", "Ali", "agent"], ["sara", "Sara Ahmed", "agent"], ["boss", "Boss", "admin"]])
    await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ($1,$2,$1||'@x.test',$3,$4)`, [id, n, role, CO]);
  const [c] = (await owner.pool.query(`INSERT INTO contact (company_id, phone, name, owner_user_id) VALUES ($1,'971500000001','Mariam','ali') RETURNING id`, [CO])).rows;
  const [t] = (await owner.pool.query(`SELECT id, stages->0->>'key' AS st FROM work_item_type WHERE company_id=$1 AND key='sales_request'`, [CO])).rows;
  [{ id: item }] = (await owner.pool.query(`INSERT INTO work_item (company_id, type_id, contact_id, stage, assignee_user_id, data) VALUES ($1,$2,$3,$4,'ali','{"amount_transferred": 1500}') RETURNING id`, [CO, t.id, c.id, t.st])).rows;
});
afterAll(async () => {
  await app.pool.end();
  await owner.pool.end();
});

describe("request notes", () => {
  it("finds the longest matching name first", () => {
    expect(findMentions("call @Sara Ahmed now", [{ id: "s1", name: "Sara" }, { id: "s2", name: "Sara Ahmed" }])).toEqual(["s2"]);
  });

  it("a note with a mention notifies the colleague", async () => {
    expect(await addNote(ali, item, "please check @Sara Ahmed")).toEqual(["sara"]);
    const n = await owner.pool.query(`SELECT kind, link FROM notification WHERE user_id='sara'`);
    expect(n.rows).toEqual([{ kind: "mention", link: `/work/item/${item}` }]);
    expect(await listNotes(boss, item)).toHaveLength(1);
  });

  it("colleagues who cannot see the customer cannot read or write its notes", async () => {
    await addNote(ali, item, "private");
    expect(await listNotes(sara, item)).toHaveLength(0);
    await expect(addNote(sara, item, "hi")).rejects.toThrow(/not found/);
  });
});

describe("board", () => {
  it("counts open requests per type and filters by search and assignee", async () => {
    const counts = await openCountsByType(boss);
    expect([...counts.values()]).toEqual([1]);
    expect((await boardView(boss, { typeKey: "sales_request", q: "Mariam" })).items).toHaveLength(1);
    expect((await boardView(boss, { typeKey: "sales_request", assignee: "none" })).items).toHaveLength(0);
    expect((await boardView(ali, { typeKey: "sales_request", assignee: "me" })).items).toHaveLength(1);
  });
});
