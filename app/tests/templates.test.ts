import { describe, it, expect, afterAll, beforeEach, beforeAll } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { contactToken, readContactToken, render } from "../src/lib/templates/render";
import { deleteTemplate, listTemplates, saveTemplate } from "../src/lib/templates/service";

const app = appDb();
const owner = ownerDb();
const agent = { kind: "user", userId: "ali", role: "agent", companyId: CO } as const;
const mgr = { kind: "user", userId: "mgr", role: "manager", companyId: CO } as const;

beforeAll(() => {
  process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef";
});
beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  for (const [id, role] of [["ali", "agent"], ["mgr", "manager"]])
    await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ($1,$1,$1||'@x.test',$2,$3)`, [id, role, CO]);
});
afterAll(async () => {
  await app.pool.end();
  await owner.pool.end();
});

describe("render", () => {
  it("fills variables, keeps unknown ones visible, builds personal form links", () => {
    const out = render("مرحباً {{contact.first_name}}، طلبك {{request.ref}} مع {{user.name}}. {{oops}} {{form:complaint}}", {
      contact: { id: "c1", name: "مريم الكعبي", phone: "971501234567" },
      user: { name: "أحمد" },
      request: { ref: 4182 },
      company: { name: "إتمام", slug: "etmam" },
      baseUrl: "https://crm.test",
    });
    expect(out).toContain("مرحباً مريم، طلبك #4182 مع أحمد.");
    expect(out).toContain("{{oops}}");
    expect(out).toContain("https://crm.test/f/etmam/complaint?c=c1.");
  });

  it("personal tokens can't be forged", () => {
    const t = contactToken("abc");
    expect(readContactToken(t)).toBe("abc");
    expect(readContactToken("abc.AAAAAAAAAAAAAAAA")).toBeNull();
    expect(readContactToken("other." + t.split(".")[1])).toBeNull();
  });
});

describe("templates", () => {
  it("managers write, agents only read", async () => {
    const id = await saveTemplate(mgr, null, { name: "ترحيب", bodyAr: "أهلاً {{contact.name}}", bodyEn: "" });
    expect((await listTemplates(agent)).map((x) => x.name)).toEqual(["ترحيب"]);
    await expect(saveTemplate(agent, id, { name: "x", bodyAr: "y", bodyEn: "" })).rejects.toThrow();
    await expect(deleteTemplate(agent, id)).rejects.toThrow();
    await deleteTemplate(mgr, id);
    expect(await listTemplates(agent)).toHaveLength(0);
  });
});
