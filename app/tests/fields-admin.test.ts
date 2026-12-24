import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { listContactFields, saveContactFields, listTagsForAdmin, createTag, renameTag, deleteTag } from "../src/lib/contacts/fields-admin";

const app = appDb();
const owner = ownerDb();
const admin = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
const agent = { kind: "user", userId: "ali", role: "agent", companyId: CO } as const;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  for (const [id, role] of [["boss", "admin"], ["ali", "agent"]]) await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ($1,$1,$1||'@x.test',$2,$3)`, [id, role, CO]);
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("customer fields", () => {
  it("adds, keeps keys, counts usage, and keeps data of removed fields", async () => {
    await owner.pool.query(`INSERT INTO setting (company_id, key, value) VALUES ($1,'contact_fields',$2)`, [CO, JSON.stringify([{ key: "maid_name", labelAr: "اسم العاملة", labelEn: "Maid Name", type: "text" }])]);
    await owner.pool.query(`INSERT INTO contact (company_id, phone, custom) VALUES ($1,'971501','{"maid_name":"Ana"}'), ($1,'971502','{"maid_name":""}')`, [CO]);
    const before = await listContactFields(admin);
    expect(before.usage).toEqual({ maid_name: 1 });
    const saved = await saveContactFields(admin, [
      { ...before.fields[0], labelAr: "اسم العاملة المنزلية" },
      { labelAr: "الجنسية", labelEn: "Nationality", type: "select", options: [{ value: "", labelAr: "الفلبين", labelEn: "Philippines" }] },
    ]);
    expect(saved.map((f) => f.key)).toEqual(["maid_name", "nationality"]);
    await saveContactFields(admin, [saved[1]]);
    expect((await owner.pool.query(`SELECT custom->>'maid_name' AS v FROM contact WHERE phone='971501'`)).rows[0].v).toBe("Ana");
    await expect(saveContactFields(agent, [])).rejects.toThrow();
  });
});

describe("tags", () => {
  it("creates, renames, merges and deletes", async () => {
    const [{ id: c }] = (await owner.pool.query(`INSERT INTO contact (company_id, phone) VALUES ($1,'971509') RETURNING id`, [CO])).rows;
    await createTag(admin, "vip");
    await createTag(admin, "VIP client");
    const tags = await listTagsForAdmin(admin);
    const vip = tags.find((t) => t.name === "vip")!, other = tags.find((t) => t.name === "VIP client")!;
    await owner.pool.query(`INSERT INTO contact_tag (company_id, contact_id, tag_id) VALUES ($1,$2,$3)`, [CO, c, vip.id]);
    expect(await renameTag(admin, vip.id, "عميل VIP")).toBe("renamed");
    expect(await renameTag(admin, other.id, "عميل VIP")).toBe("merged");
    const after = await listTagsForAdmin(admin);
    expect(after).toEqual([{ id: vip.id, name: "عميل VIP", n: 1 }]);
    await deleteTag(admin, vip.id);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM contact_tag`)).rows[0].n).toBe(0);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM contact`)).rows[0].n).toBe(1);
  });
});

describe("imported GoHighLevel fields", () => {
  it("are offered and can be adopted under their stored key", async () => {
    await owner.pool.query(`INSERT INTO contact (company_id, phone, custom) VALUES ($1,'971511','{"ghl:Maid Name":"Ana","ghl:whatsapp_numbers":["x"]}')`, [CO]);
    const { hidden } = await listContactFields(admin);
    expect(hidden).toEqual([{ key: "ghl:Maid Name", name: "Maid Name", n: 1 }]);
    const saved = await saveContactFields(admin, [{ key: "ghl:Maid Name", labelAr: "اسم العاملة", labelEn: "Maid Name", type: "text" }]);
    expect(saved[0].key).toBe("ghl:Maid Name");
    expect((await listContactFields(admin)).hidden).toEqual([]);
  });
});
