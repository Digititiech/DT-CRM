import { describe, it, expect, afterAll, beforeEach, beforeAll } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { seedDefaults } from "../src/db/seed-defaults";
import { installStarterPack } from "../src/lib/automation/starter";
import { processAutomations } from "../src/lib/automation/engine";
import { submitForm } from "../src/lib/forms/service";
import { getPool } from "../src/db/client";

const app = appDb();
const owner = ownerDb();
const admin = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
const T0 = new Date(Date.now() + 1000);
const run = (at = T0) => processAutomations(CO, app.db, { now: () => at, random: () => 0.5, baseUrl: "https://crm.test" });
let slug: string;

beforeAll(() => {
  process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef";
  process.env.DATABASE_URL = app.pool.options.connectionString;
});
beforeEach(async () => {
  await resetData(owner.pool);
  await seedDefaults(owner.pool, CO);
  [{ slug }] = (await owner.pool.query(`SELECT slug FROM company WHERE id=$1`, [CO])).rows;
  for (const [id, role] of [["ali", "agent"], ["boss", "admin"], ["mgr", "manager"]])
    await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ($1,$1,$1||'@x.test',$2,$3)`, [id, role, CO]);
  await owner.pool.query(`INSERT INTO whatsapp_number (company_id, phone, label, type, status) VALUES ($1,'971500000999','CS','customer_service','connected')`, [CO]);
  await owner.pool.query(`INSERT INTO contact (company_id, phone, name, owner_user_id) VALUES ($1,'971501112222','سالم','ali')`, [CO]);
});
afterAll(async () => {
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("starter pack", () => {
  it("installs off, once, and only for admins", async () => {
    await expect(installStarterPack({ ...admin, userId: "mgr", role: "manager" })).rejects.toThrow();
    const n = await installStarterPack(admin);
    expect(n).toBeGreaterThan(10);
    expect(await installStarterPack(admin)).toBe(0);
    const r = (await owner.pool.query(`SELECT count(*) FILTER (WHERE active)::int "on", count(*)::int n FROM automation_rule`)).rows[0];
    expect(r).toEqual({ on: 0, n });
    expect((await owner.pool.query(`SELECT count(*)::int n FROM form WHERE slug='rating'`)).rows[0].n).toBe(1);
  });

  it("a good rating sends the Google link after the wait; a low one alerts managers", async () => {
    await installStarterPack(admin);
    await owner.pool.query(`UPDATE automation_rule SET active = true WHERE name LIKE 'نتيجة التقييم%'`);
    await submitForm(slug, "rating", (() => { const f = new FormData(); f.set("q_name", "x"); f.set("q_phone", "0501112222"); f.set("q_score", "5"); return f; })(), app.db);
    await run();
    expect((await owner.pool.query(`SELECT count(*)::int n FROM message WHERE status = 'scheduled'`)).rows[0].n).toBe(0);
    await run(new Date(T0.getTime() + 121 * 60_000));
    const [m] = (await owner.pool.query(`SELECT body FROM message WHERE status = 'scheduled'`)).rows;
    expect(m.body).toContain("جوجل");
    await submitForm(slug, "rating", (() => { const f = new FormData(); f.set("q_name", "x"); f.set("q_phone", "0501112222"); f.set("q_score", "2"); return f; })(), app.db);
    await run(new Date(T0.getTime() + 122 * 60_000));
    const notes = (await owner.pool.query(`SELECT user_id FROM notification ORDER BY user_id`)).rows.map((r) => r.user_id);
    expect(notes).toEqual(["boss", "mgr"]);
    // Both ratings are cards in the ratings workflow, filed under good and low.
    const cards = (await owner.pool.query(`SELECT w.stage, w.data->>'score' AS score, w.title FROM work_item w JOIN work_item_type t ON t.id = w.type_id WHERE t.key = 'rating' ORDER BY w.created_at`)).rows;
    expect(cards.map((c) => [c.stage, c.score])).toEqual([["good", "5"], ["bad", "2"]]);
    expect(cards[1].title).toMatch(/ \| 2\/5 \| \d\d\/\d\d\/\d{4}$/);
  });

  it("owner assignment greets the customer with the owner's name", async () => {
    await installStarterPack(admin);
    await owner.pool.query(`UPDATE automation_rule SET active = true WHERE name LIKE 'تعيين المسؤول%'`);
    const [c] = (await owner.pool.query(`SELECT id FROM contact`)).rows;
    await owner.pool.query(`INSERT INTO automation_job (company_id, event, payload, run_at) VALUES ($1,'contact.owner_assigned',$2,$3)`, [CO, JSON.stringify({ contactId: c.id, to: "ali" }), T0]);
    await run();
    const [m] = (await owner.pool.query(`SELECT body FROM message WHERE status = 'scheduled'`)).rows;
    expect(m.body).toContain("معك ali");
  });
});

describe("starter forms", () => {
  it("installs the office's seven forms once, wired to request fields", async () => {
    await installStarterPack(admin);
    await installStarterPack(admin);
    const forms = (await owner.pool.query(`SELECT slug, create_type_key FROM form ORDER BY slug`)).rows;
    expect(forms.map((f) => f.slug)).toEqual(["complaint", "file-upload", "general-queries", "rating", "review-request", "sales-request", "vip-request"]);
    const r = await submitForm(slug, "sales-request", (() => { const f = new FormData(); f.set("q_name", "x"); f.set("q_phone", "0501112299"); f.set("q_profession", "driver"); f.set("q_lead_source", "whatsapp"); return f; })(), app.db);
    const [item] = (await owner.pool.query(`SELECT data FROM work_item WHERE id=$1`, [r.workItemId])).rows;
    expect(item.data).toMatchObject({ profession: "driver", lead_source: "whatsapp" });
  });
});
