import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { checkImport, parseCsv, importContactsCsv, readImport, runImport } from "../src/lib/contacts/import-csv";
import { readSheet, writeXlsx } from "../src/lib/contacts/sheet";
import { strToU8, zipSync } from "fflate";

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
    expect(r).toEqual({ created: 1, updated: 1, skipped: [{ row: 4, reason: "invalid phone", detail: "12" }], notes: [] });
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
    expect(r).toEqual({ created: 2, updated: 0, skipped: [{ row: 3, reason: "already exists" }], notes: [] });
    const rows = (await owner.pool.query(`SELECT phone, owner_user_id o FROM contact ORDER BY phone`)).rows;
    expect(rows).toEqual([{ phone: "971501110001", o: null }, { phone: "971502223333", o: "sara" }, { phone: "971502224444", o: "sara" }]);
  });
  it("refuses a file without a phone column", async () => {
    await expect(importContactsCsv(admin, "name\nx")).rejects.toThrow(/phone column/);
  });
});

describe("Excel file, checked before it goes in (order of 2027-01-02, item 9)", () => {
  /** A sheet the way Excel writes it: shared strings, a phone kept as a number, a date, an empty row. */
  const excel = () => {
    const P = "http://schemas.openxmlformats.org";
    return zipSync({
      "xl/workbook.xml": strToU8(`<workbook xmlns:r="${P}/officeDocument/2006/relationships"><sheets><sheet name="a" sheetId="1" r:id="rId9"/></sheets></workbook>`),
      "xl/_rels/workbook.xml.rels": strToU8(`<Relationships><Relationship Id="rId9" Type="x" Target="worksheets/sheet7.xml"/></Relationships>`),
      "xl/styles.xml": strToU8(`<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\-mm\\-yyyy"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>`),
      "xl/sharedStrings.xml": strToU8(`<sst><si><t>العميل الكريم</t></si><si><t>رقم الهاتف</t></si><si><r><t>أم </t></r><r><t>خالد &amp; أولادها</t></r></si><si><t>Joined</t></si></sst>`),
      "xl/worksheets/sheet7.xml": strToU8(`<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c><c r="D1" t="s"><v>3</v></c></row><row r="3"><c r="A3" t="s"><v>2</v></c><c r="B3"/><c r="C3"><v>9.71502223333E11</v></c><c r="D3" s="1"><v>46389</v></c></row></sheetData></worksheet>`),
    });
  };
  it("reads names, a phone stored as a number and dates; row numbers stay Excel's", () => {
    expect(readSheet(excel())).toEqual([["العميل الكريم", "", "رقم الهاتف", "Joined"], [], ["أم خالد & أولادها", "", "971502223333", "2027-01-02"]]);
  });
  it("the template comes back as it was written; old .xls and broken files are refused; Arabic Windows CSV reads", () => {
    const rows = [["الاسم", "رقم الهاتف"], ["<أ>", "0501112222"]];
    expect(readSheet(writeXlsx("عملاء", rows))).toEqual(rows);
    expect(() => readSheet(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).toThrow(/old .xls/);
    expect(() => readSheet(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]))).toThrow(/could not be read/);
    expect(readSheet(new Uint8Array([0xe3, 0xcd, 0xe3, 0xcf, 0x3b, 0x31]))).toEqual([["محمد", "1"]]);
    expect(parseCsv("a;b\nx, y;2")).toEqual([["a", "b"], ["x, y", "2"]]);
  });
  it("columns are suggested, then chosen; the check saves nothing and says what it found", async () => {
    const rows = [["العميل الكريم", "رقم الهاتف", "البريد", "المهنة"], ["خالد", "0502223333", "bad@", "طيار"], ["مكرر", "+971 50 222 3333", "", ""], ["قديم جديد", "0501110001", "new@x.test", ""], ["ناقص", "", "", ""]];
    const p = await readImport(admin, rows);
    expect(p.total).toBe(4);
    expect(p.columns.map((c) => c.target)).toEqual([null, "phone", "email", "custom:profession"]);
    const map = ["name", "phone", "email", "custom:profession"];
    const c = await checkImport(admin, rows, map);
    expect(c).toMatchObject({ fresh: 1, existing: 1, examples: [{ row: 4, file: "قديم جديد", name: "قديم" }] });
    expect(c.skipped).toEqual([{ row: 3, reason: "repeated in the file", detail: "2" }, { row: 5, reason: "no phone" }]);
    expect(c.notes).toEqual([{ row: 2, reason: "invalid email", detail: "bad@" }, { row: 2, reason: "unknown choice", detail: "المهنة: طيار" }]);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM contact`)).rows[0].n).toBe(1);
    await expect(checkImport(admin, rows, ["name", null, null, null])).rejects.toThrow(/phone column/);
    await expect(checkImport(admin, rows, ["phone", "phone", null, null])).rejects.toThrow(/one column/);
    await expect(runImport(admin, rows, map, "" as never)).rejects.toThrow(/choose what to do/);
  });
  it("each decision does what it says to customers already there", async () => {
    const rows = [["الاسم", "رقم الهاتف", "البريد"], ["اسم جديد", "0501110001", "new@x.test"]];
    const map = ["name", "phone", "email"];
    const now = async () => (await owner.pool.query(`SELECT name, email FROM contact`)).rows[0];
    expect(await runImport(admin, rows, map, "skip")).toMatchObject({ created: 0, updated: 0, skipped: [{ row: 2, reason: "already exists" }] });
    expect(await now()).toEqual({ name: "قديم", email: null });
    await runImport(admin, rows, map, "fill");
    expect(await now()).toEqual({ name: "قديم", email: "new@x.test" });
    await runImport(admin, rows, map, "overwrite");
    expect(await now()).toEqual({ name: "اسم جديد", email: "new@x.test" });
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
