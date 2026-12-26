import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { seedDefaults } from "../src/db/seed-defaults";
import { listTypesForAdmin, saveType, setTypeActive, type TypeInput } from "../src/lib/work/types-admin";

const app = appDb();
const owner = ownerDb();
const admin = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
const agent = { kind: "user", userId: "ali", role: "agent", companyId: CO } as const;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await seedDefaults(owner.pool, CO, "ghl");
  for (const [id, role] of [["boss", "admin"], ["ali", "agent"]]) await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ($1,$1,$1||'@x.test',$2,$3)`, [id, role, CO]);
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

const toInput = (t: Awaited<ReturnType<typeof listTypesForAdmin>>[number]): TypeInput => ({ nameAr: t.nameAr, nameEn: t.nameEn, stages: t.stages, fields: t.fields, rules: t.rules });

describe("request types editor", () => {
  it("renames a stage and adds one, keeping existing keys", async () => {
    const vip = (await listTypesForAdmin(admin)).find((t) => t.key === "vip_request")!;
    const input = toInput(vip);
    input.stages[0] = { ...input.stages[0], nameAr: "VIP — جديد" };
    input.stages.push({ nameAr: "بانتظار التأشيرة", nameEn: "Awaiting visa" });
    await saveType(admin, "vip_request", input);
    const after = (await listTypesForAdmin(admin)).find((t) => t.key === "vip_request")!;
    expect(after.stages[0]).toEqual({ key: "new_vip", nameAr: "VIP — جديد", nameEn: "New VIP" });
    expect(after.stages.at(-1)).toMatchObject({ nameAr: "بانتظار التأشيرة" });
    expect(after.stages.at(-1)!.key).toMatch(/^s_[0-9a-f]{6}$/);
  });

  it("a stage holding requests moves them before it goes", async () => {
    const [{ id: c }] = (await owner.pool.query(`INSERT INTO contact (company_id, phone) VALUES ($1,'971501110000') RETURNING id`, [CO])).rows;
    const [{ id: tid }] = (await owner.pool.query(`SELECT id FROM work_item_type WHERE key='vip_request'`)).rows;
    await owner.pool.query(`INSERT INTO work_item (company_id, type_id, contact_id, stage) VALUES ($1,$2,$3,'processing')`, [CO, tid, c]);
    const vip = (await listTypesForAdmin(admin)).find((t) => t.key === "vip_request")!;
    expect(vip.perStage.processing).toBe(1);
    const input = toInput(vip);
    input.stages = input.stages.filter((s) => s.key !== "processing");
    await expect(saveType(admin, "vip_request", input)).rejects.toThrow(/stage has requests:processing:1/);
    await saveType(admin, "vip_request", { ...input, moveTo: { processing: "completed" } });
    expect((await owner.pool.query(`SELECT stage FROM work_item`)).rows).toEqual([{ stage: "completed" }]);
  });

  it("creates a type with a list field and close reasons", async () => {
    const key = await saveType(admin, null, {
      nameAr: "نقل كفالة",
      nameEn: "Sponsorship transfer",
      stages: [{ nameAr: "جديد", nameEn: "New" }, { nameAr: "مكتمل", nameEn: "Done" }],
      fields: [{ labelAr: "الجنسية", labelEn: "Nationality", type: "select", options: [{ value: "", labelAr: "الفلبين", labelEn: "Philippines" }] }],
      rules: { statuses: ["won", "abandoned"], abandonedReasons: ["العميل ألغى", " "] },
    });
    expect(key).toBe("sponsorship_transfer");
    const t = (await listTypesForAdmin(admin)).find((x) => x.key === key)!;
    expect(t.fields[0]).toMatchObject({ key: "nationality", type: "select", options: [{ value: "philippines", labelAr: "الفلبين" }] });
    expect(t.rules).toEqual({ statuses: ["open", "won", "abandoned"], lostNeedsReason: false, abandonedReasons: ["العميل ألغى"], lostReasons: [] });
  });

  it("validates, hides, and refuses employees", async () => {
    await expect(saveType(admin, null, { nameAr: "", nameEn: "", stages: [], fields: [], rules: { statuses: [] } })).rejects.toMatchObject({ field: "nameAr" });
    await expect(saveType(admin, null, { nameAr: "x", nameEn: "", stages: [{ nameAr: "a", nameEn: "" }], fields: [{ labelAr: "l", labelEn: "", type: "select" }], rules: { statuses: [] } })).rejects.toMatchObject({ field: "fields" });
    await setTypeActive(admin, "refund", false);
    expect((await owner.pool.query(`SELECT active FROM work_item_type WHERE key='refund'`)).rows[0].active).toBe(false);
    await expect(listTypesForAdmin(agent)).rejects.toThrow();
  });
});
