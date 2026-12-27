import { afterAll, beforeEach, expect, it } from "vitest";
import { appDb, ownerDb, resetData, CO, OTHER_CO } from "./helpers";

const app = appDb();
const owner = ownerDb();
const q = (sql: string) => owner.pool.query(sql);
beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
});
afterAll(async () => {
  await (await import("../src/db/client")).getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

it("reads the setup steps from the company's own data, and stays hidden once put away", async () => {
  const { setupProgress, hideSetup } = await import("../src/lib/getting-started");
  const admin = { kind: "user" as const, userId: "a", role: "admin" as const, companyId: CO };
  await q(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ('a','A','a@x.test','admin','${CO}'), ('z','Z','z@x.test','admin','${OTHER_CO}')`);
  await q(`INSERT INTO contact (company_id, phone) VALUES ('${OTHER_CO}', '971500000009')`);
  expect(await setupProgress(admin)).toEqual({ company: false, hours: false, number: false, team: false, contacts: false, template: false });
  await q(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ('b','B','b@x.test','agent','${CO}')`);
  await q(`INSERT INTO contact (company_id, phone) VALUES ('${CO}', '971500000001')`);
  expect(await setupProgress(admin)).toMatchObject({ team: true, contacts: true, number: false });
  await expect(hideSetup({ ...admin, userId: "b", role: "agent" })).rejects.toThrow(/forbidden/);
  await hideSetup(admin);
  expect(await setupProgress(admin)).toBeNull();
});
