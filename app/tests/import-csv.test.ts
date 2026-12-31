import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { parseCsv, importContactsCsv } from "../src/lib/contacts/import-csv";

const app = appDb();
const owner = ownerDb();
const admin = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  for (const [id, role] of [["boss", "admin"], ["sara", "agent"]]) await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ($1,$1,$1||'@x.test',$2,$3)`, [id, role, CO]);
  await owner.pool.query(`INSERT INTO setting (company_id, key, value) VALUES ($1,'contact_fields',$2)`, [CO, JSON.stringify([{ key: "profession", labelAr: "المهنة", labelEn: "Profession", type: "select", options: [{ value: "driver", labelAr: "سائق", labelEn: "Driver" }] }])]);
  await owner.pool.query(`INSERT INTO contact (company_id, phone, name, custom) VALUES ($1,'971501110001','قديم','{"profession":"driver"}')`, [CO]);
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("CSV import", () => {
  it("parses quotes, commas inside quotes and a BOM", () => {
    expect(parseCsv('\uFEFFa,b\r\n"x, y","say ""hi"""\n')).toEqual([["a", "b"], ["x, y", 'say "hi"']]);
  });
  it("creates new customers, fills blanks of existing ones, maps fields, tags and owners", async () => {
    const csv = ["الاسم,رقم الهاتف,الوسوم,بريد المسؤول,المهنة", 'خالد,050 222 3333,vip|عرض,sara@x.test,سائق', "جديد للقديم,0501110001,vip,,", "بلا رقم,12,,,"].join("\n");
    const r = await importContactsCsv(admin, csv);
    expect(r).toEqual({ created: 1, updated: 1, skipped: [{ row: 4, reason: "invalid phone" }] });
    const rows = (await owner.pool.query(`SELECT phone, name, owner_user_id, custom FROM contact ORDER BY phone`)).rows;
    expect(rows).toEqual([
      { phone: "971501110001", name: "قديم", owner_user_id: null, custom: { profession: "driver" } },
      { phone: "971502223333", name: "خالد", owner_user_id: "sara", custom: { profession: "driver" } },
    ]);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM contact_tag`)).rows[0].n).toBe(3);
  });
  it("an employee's file: new customers are theirs, another's customer is skipped, not a failed file", async () => {
    const agent = { kind: "user", userId: "sara", role: "agent", companyId: CO } as const;
    const r = await importContactsCsv(agent, ["الاسم,رقم الهاتف,الوسوم,بريد المسؤول", "خالد,0502223333,vip,boss@x.test", "قديم,0501110001,,", "هدى,0502224444,,"].join("\n"));
    expect(r).toEqual({ created: 2, updated: 0, skipped: [{ row: 3, reason: "already exists" }] });
    const rows = (await owner.pool.query(`SELECT phone, owner_user_id o FROM contact ORDER BY phone`)).rows;
    expect(rows).toEqual([{ phone: "971501110001", o: null }, { phone: "971502223333", o: "sara" }, { phone: "971502224444", o: "sara" }]);
  });
  it("refuses a file without a phone column", async () => {
    await expect(importContactsCsv(admin, "name\nx")).rejects.toThrow(/phone column/);
  });
});

describe("saved lists", () => {
  it("keeps only filter keys; shared lists only for managers; others can't delete", async () => {
    const { saveList, listSavedLists, deleteList } = await import("../src/lib/contacts/lists");
    const agent = { kind: "user", userId: "sara", role: "agent", companyId: CO } as const;
    const id = await saveList(admin, "VIP النشطون", "tag=abc&days=30&evil=1", true);
    await saveList(agent, "عملائي", "view=mine", true); // employees can't share
    const rows = (await owner.pool.query(`SELECT name, query, user_id FROM contact_list ORDER BY name`)).rows;
    expect(rows).toEqual([{ name: "VIP النشطون", query: "tag=abc&days=30", user_id: null }, { name: "عملائي", query: "view=mine", user_id: "sara" }]);
    expect((await listSavedLists(agent)).map((l) => l.name).sort()).toEqual(["VIP النشطون", "عملائي"]);
    await expect(deleteList(agent, id)).rejects.toThrow();
    await expect(saveList(admin, "x", "", false)).rejects.toThrow(/filter/);
  });
});
