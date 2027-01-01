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
  expect((await setupProgress(admin))!.done).toEqual({ company: false, hours: true, invoicing: false, number: false, team: false, contacts: false, template: false });
  await q(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ('b','B','b@x.test','agent','${CO}')`);
  await q(`INSERT INTO contact (company_id, phone) VALUES ('${CO}', '971500000001')`);
  const p = (await setupProgress(admin))!;
  expect(p.done).toMatchObject({ team: true, contacts: true, number: false });
  // Currency and hours are in force from the start: shown with their values, never as missing.
  expect(p.region).toMatchObject({ currency: "AED" });
  await expect(hideSetup({ ...admin, userId: "b", role: "agent" })).rejects.toThrow(/forbidden/);
  await hideSetup(admin);
  expect(await setupProgress(admin)).toBeNull();
});

it("opens the guided setup once, and only for a company nobody set up", async () => {
  const { guideNeeded, guideSeen } = await import("../src/lib/getting-started");
  await q(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ('a','A','a@x.test','admin','${CO}'), ('b','B','b@x.test','agent','${CO}')`);
  const admin = { kind: "user" as const, userId: "a", role: "admin" as const, companyId: CO };
  expect(await guideNeeded(admin)).toBe(true);
  expect(await guideNeeded({ ...admin, userId: "b", role: "agent" })).toBe(false);
  await q(`INSERT INTO contact (company_id, phone) VALUES ('${CO}', '971500000001')`);
  expect(await guideNeeded(admin)).toBe(false); // already at work
  await q(`DELETE FROM contact`);
  await guideSeen(admin);
  expect(await guideNeeded(admin)).toBe(false);
});
