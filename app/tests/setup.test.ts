import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData } from "./helpers";
import { createFirstPlatformAdmin, needsSetup } from "../src/lib/setup";

const app = appDb();
const owner = ownerDb();
const good = { code: "setup-code-123456", name: "Owner", email: "Owner@X.test", password: "a-long-password-1" };

beforeEach(async () => {
  await resetData(owner.pool);
  process.env.SETUP_TOKEN = good.code;
});
afterAll(async () => {
  delete process.env.SETUP_TOKEN;
  await app.pool.end();
  await owner.pool.end();
});

describe("first-run setup", () => {
  it("is off without a setup token on the server", async () => {
    delete process.env.SETUP_TOKEN;
    expect(await needsSetup(app.pool)).toBe(false);
    await expect(createFirstPlatformAdmin(good, app.pool)).rejects.toThrow(/setup is off/);
  });

  it("rejects a wrong code and a short password", async () => {
    await expect(createFirstPlatformAdmin({ ...good, code: "nope" }, app.pool)).rejects.toThrow(/wrong code/);
    await expect(createFirstPlatformAdmin({ ...good, password: "short" }, app.pool)).rejects.toThrow(/12/);
  });

  it("creates exactly one platform admin, then closes (as the restricted app role)", async () => {
    expect(await needsSetup(app.pool)).toBe(true);
    await createFirstPlatformAdmin(good, app.pool);
    const u = await owner.pool.query(`SELECT email, platform_role, company_id FROM "user"`);
    expect(u.rows).toEqual([{ email: "owner@x.test", platform_role: "admin", company_id: null }]);
    const a = await owner.pool.query(`SELECT count(*)::int n FROM account WHERE provider_id = 'credential'`);
    expect(a.rows[0].n).toBe(1);
    expect(await needsSetup(app.pool)).toBe(false);
    await expect(createFirstPlatformAdmin({ ...good, email: "two@x.test" }, app.pool)).rejects.toThrow(/already set up/);
  });
});
