import { describe, it, expect, afterAll, beforeEach, beforeAll } from "vitest";
import { eq } from "drizzle-orm";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import * as s from "../src/db/schema";
import { seedDefaults } from "../src/db/seed-defaults";
import { GhlClient } from "../src/import/ghl-client";
import { openToken, requeueInterruptedImports, runNextImport, sealToken, startImport } from "../src/lib/platform/imports";

const owner = ownerDb();
const app = appDb();
const old = "2026-01-01T10:00:00.000Z";
const recent = new Date(Date.now() - 5 * 864e5).toISOString();
const admin = { id: "padmin", platformRole: "admin" as const };
const TOKEN = "pit-0123456789abcdef0123456789";

function fakeGhl() {
  const calls: string[] = [];
  let msgCall = 0;
  const f: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    calls.push(`${init?.method} ${url.pathname}`);
    expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (url.pathname.endsWith("/customFields"))
      return json({ customFields: [{ id: "cf1", name: "Profession" }, { id: "cf2", name: "Something Else" }, { id: "cf3", name: "Complaint Type" }] });
    if (url.pathname === "/users/") return json({ users: [{ id: "gu1", name: "Agent One", email: "Agent1@x.test" }] });
    if (url.pathname === "/contacts/search") {
      const body = JSON.parse(String(init?.body));
      if (body.searchAfter) return json({ contacts: [] });
      return json({
        contacts: [
          {
            id: "gc1",
            contactName: "Customer A",
            phone: "+971 50 111 2222",
            tags: ["vip", "971500000001"],
            assignedTo: "gu1",
            customFields: [{ id: "cf1", value: "Maid / خادمة" }, { id: "cf2", value: "keep me" }],
            dateAdded: old,
            searchAfter: [1, "gc1"],
          },
          { id: "gc2", firstName: "No", lastName: "Phone", phone: null, searchAfter: [2, "gc2"] },
        ],
      });
    }
    if (url.pathname === "/opportunities/pipelines")
      return json({
        pipelines: [
          { id: "p1", name: "Call Center", stages: [{ id: "s1", name: "Sales" }] },
          { id: "p2", name: "Sales Complain", stages: [{ id: "s2", name: "New Complain" }] },
          { id: "p3", name: "Client With Owner and Follower", stages: [{ id: "s3", name: "x" }] },
        ],
      });
    if (url.pathname === "/opportunities/search")
      return json({
        opportunities: [
          { id: "o1", name: "Old sale", pipelineId: "p1", pipelineStageId: "s1", contactId: "gc1", status: "open", updatedAt: old, createdAt: old },
          {
            id: "o2",
            name: "Fresh complaint",
            pipelineId: "p2",
            pipelineStageId: "s2",
            contactId: "gc1",
            status: "open",
            assignedTo: "gu1",
            updatedAt: recent,
            customFields: [{ id: "cf3", fieldValue: "late" }],
          },
          { id: "o3", pipelineId: "p3", pipelineStageId: "s3", contactId: "gc1", status: "open" },
          { id: "o4", pipelineId: "p1", pipelineStageId: "s1", contactId: "unknown", status: "open" },
        ],
        meta: {},
      });
    if (url.pathname === "/conversations/messages/export") {
      msgCall++;
      if (msgCall === 1)
        return json({
          messages: [
            { id: "m1", contactId: "gc1", direction: "inbound", body: "hello", dateAdded: "2026-12-01T10:00:00Z" },
            { id: "m2", contactId: "gc1", direction: "outbound", body: "voice", attachments: ["https://cdn.test/a.ogg"], dateAdded: "2026-12-01T10:01:00Z" },
            { id: "m3", contactId: "nobody", direction: "inbound", body: "?", dateAdded: "2026-12-01T10:02:00Z" },
          ],
          nextCursor: "c2",
        });
      if (msgCall === 2) return new Response("expired", { status: 400 });
      return json({ messages: [] });
    }
    return new Response("not found", { status: 404 });
  };
  return { ghl: new GhlClient("tok", "loc1", f, "https://ghl.test"), calls };
}

beforeAll(() => {
  process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef";
});
beforeEach(async () => {
  await resetData(owner.pool);
  await seedDefaults(owner.pool, CO, "ghl");
  await owner.pool.query(`INSERT INTO "user" (id, name, email, platform_role, company_id) VALUES ('padmin','P','p@x.test','admin',NULL)`);
});
afterAll(async () => {
  await owner.pool.end();
  await app.pool.end();
});

describe("import jobs", () => {
  it("seals tokens so they cannot be read back without the key", () => {
    const sealed = sealToken(TOKEN);
    expect(sealed).not.toContain("pit-");
    expect(openToken(sealed)).toBe(TOKEN);
  });

  it("only a platform admin can start one, one at a time per company", async () => {
    await expect(startImport({ id: "x", platformRole: "staff" }, { companyId: CO, locationId: "loc1abcdefgh", token: TOKEN, steps: ["users"] }, owner.db)).rejects.toThrow(/forbidden/);
    await startImport(admin, { companyId: CO, locationId: "loc1abcdefgh", token: TOKEN, steps: ["users"] }, owner.db);
    await expect(startImport(admin, { companyId: CO, locationId: "loc1abcdefgh", token: TOKEN, steps: ["users"] }, owner.db)).rejects.toThrow(/already running/);
  });

  it("runs the import as the restricted role inside the company, then wipes the token", async () => {
    const id = await startImport(admin, { companyId: CO, locationId: "loc1abcdefgh", token: TOKEN, steps: ["users", "contacts", "opportunities", "messages"] }, owner.db);
    let seenToken = "";
    const ran = await runNextImport({
      db: owner.db,
      databaseUrl: app.pool.options.connectionString,
      client: (t) => {
        seenToken = t;
        return fakeGhl().ghl;
      },
    });
    expect(ran).toBe(id);
    expect(seenToken).toBe(TOKEN);
    const [job] = await owner.db.select().from(s.importJob).where(eq(s.importJob.id, id));
    expect(job.status).toBe("done");
    expect(job.tokenEnc).toBeNull();
    expect(job.log).toContain("done in");
    expect(job.log).not.toContain(TOKEN);
    const contacts = await owner.pool.query(`SELECT company_id FROM contact`);
    expect(contacts.rowCount).toBeGreaterThan(0);
    expect(new Set(contacts.rows.map((r) => r.company_id))).toEqual(new Set([CO]));
    expect(await runNextImport({ db: owner.db, databaseUrl: app.pool.options.connectionString })).toBeNull();
  });

  it("a failing import is marked failed, masks secrets and still wipes the token", async () => {
    const id = await startImport(admin, { companyId: CO, locationId: "loc1abcdefgh", token: TOKEN, steps: ["users"] }, owner.db);
    const failing = new GhlClient(TOKEN, "loc1", async () => new Response(`denied Bearer ${TOKEN}`, { status: 401 }), "https://ghl.test");
    await runNextImport({ db: owner.db, databaseUrl: app.pool.options.connectionString, client: () => failing });
    const [job] = await owner.db.select().from(s.importJob).where(eq(s.importJob.id, id));
    expect(job.status).toBe("failed");
    expect(job.tokenEnc).toBeNull();
    expect(job.error).toContain("401");
    expect(job.error).not.toContain(TOKEN);
  });

  it("a job cut off by a restart goes back in the queue", async () => {
    const id = await startImport(admin, { companyId: CO, locationId: "loc1abcdefgh", token: TOKEN, steps: ["users"] }, owner.db);
    await owner.db.update(s.importJob).set({ status: "running" }).where(eq(s.importJob.id, id));
    expect(await requeueInterruptedImports(owner.db)).toBe(1);
    const [job] = await owner.db.select().from(s.importJob).where(eq(s.importJob.id, id));
    expect(job.status).toBe("queued");
  });
});
