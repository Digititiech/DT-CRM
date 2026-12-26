import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { ownerDb, resetData, CO } from "./helpers";
import * as s from "../src/db/schema";
import { seedDefaults } from "../src/db/seed-defaults";
import { GhlClient } from "../src/import/ghl-client";
import { importContacts, importMessages, importOpportunities, importUsers, loadFieldNames } from "../src/import/ghl-import";
import { mapCustomValues, mapMessage, mapPipelineStage, normPhone } from "../src/import/ghl-map";
import { contactFields } from "../src/import/ghl-map";

const owner = ownerDb();
const db = owner.db;
const quiet = () => {};
const old = "2026-01-01T10:00:00.000Z";
const recent = new Date(Date.now() - 5 * 864e5).toISOString();

/** Fake GoHighLevel: answers by path, records calls, checks the token header. */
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

beforeEach(async () => {
  await resetData(owner.pool);
  await seedDefaults(owner.pool, CO, "ghl");
});
afterAll(() => owner.pool.end());

describe("ghl mapping", () => {
  it("normalises phones", () => {
    expect(normPhone("+971 50-111-2222")).toBe("971501112222");
    expect(normPhone("0501112222")).toBe("971501112222");
    expect(normPhone("00971501112222")).toBe("971501112222");
    expect(normPhone("123")).toBeNull();
  });
  it("maps pipelines to ticket types", () => {
    expect(mapPipelineStage("Call Center", "VIP")).toEqual({ typeKey: "vip_request", stage: "new_vip" });
    expect(mapPipelineStage("Admin Complain", "Solved")).toEqual({ typeKey: "complaint", stage: "solved", data: { category: "admin" } });
    expect(mapPipelineStage("Refunds", "Paid")?.stage).toBe("paid");
    expect(mapPipelineStage("Client With Owner and Follower", "Any")).toBeNull();
  });
  it("keeps unknown custom fields verbatim", () => {
    const out = mapCustomValues([{ id: "a", value: "Driver" }, { id: "b", value: "x" }], new Map([["a", "Profession"], ["b", "Odd"]]), contactFields);
    expect(out).toEqual({ profession: "driver", "ghl:Odd": "x" });
  });
  it("turns attachments into media rows", () => {
    const rows = mapMessage({ id: "m", direction: "outbound", body: "cap", attachments: ["https://x/y.jpg", "https://x/z.pdf"] });
    expect(rows.map((r) => [r.kind, r.body, r.externalId])).toEqual([
      ["image", "cap", "ghl:m:0"],
      ["document", null, "ghl:m:1"],
    ]);
  });
});

describe("ghl import", () => {
  it("imports users, contacts, tickets and messages, and is idempotent", async () => {
    const run = async () => {
      const { ghl } = fakeGhl();
      const names = await loadFieldNames(ghl);
      await importUsers(db, ghl, quiet);
      const c = await importContacts(db, ghl, names, quiet);
      const o = await importOpportunities(db, ghl, names, quiet);
      const m = await importMessages(db, ghl, quiet, { since: "2026-01-01" });
      return { c, o, m };
    };
    const first = await run();
    expect(first.c).toEqual({ total: 1, skipped: 1 });
    expect(first.o).toMatchObject({ imported: 2, active: 1, archived: 1, skippedPipeline: 1, skippedNoContact: 1 });
    expect(first.m.unmatched).toBe(1);

    const [u] = await db.select().from(s.user);
    expect(u).toMatchObject({ email: "agent1@x.test", active: false });

    const [c] = await db.select().from(s.contact);
    expect(c).toMatchObject({ phone: "971501112222", name: "Customer A", ownerUserId: u.id, externalId: "gc1" });
    expect(c.custom).toMatchObject({ profession: "maid", "ghl:Something Else": "keep me", "ghl:whatsapp_numbers": ["971500000001"] });
    const tags = await db.select().from(s.tag);
    expect(tags.map((t) => t.name)).toEqual(["vip"]);

    const items = await db.select().from(s.workItem);
    const complaint = items.find((i) => i.externalId === "ghl:o2")!;
    expect(complaint).toMatchObject({ stage: "new", assigneeUserId: u.id, archivedAt: null });
    expect(complaint.data).toMatchObject({ category: "sales" });
    expect(items.find((i) => i.externalId === "ghl:o1")!.archivedAt).not.toBeNull();

    const msgs = await db.select().from(s.message);
    expect(msgs.map((x) => [x.direction, x.kind, x.mediaPath]).sort()).toEqual([
      ["in", "text", null],
      ["out", "audio", "url:https://cdn.test/a.ogg"],
    ]);
    const [prog] = await db.select().from(s.setting).where(eq(s.setting.key, "ghl_import_messages"));
    expect(prog.value).toEqual({ lastDate: "2026-12-01T10:02:00Z" });

    await run(); // second run: nothing duplicated
    expect(await db.$count(s.contact)).toBe(1);
    expect(await db.$count(s.workItem)).toBe(2);
    expect(await db.$count(s.message)).toBe(2);
    expect(await db.$count(s.conversation)).toBe(1);
  });

  it("does not overwrite data already edited in DT-CRM", async () => {
    await db.insert(s.contact).values({ phone: "971501112222", name: "Edited name", custom: { profession: "driver" } });
    const { ghl } = fakeGhl();
    await importContacts(db, ghl, await loadFieldNames(ghl), quiet);
    const [c] = await db.select().from(s.contact);
    expect(c.name).toBe("Edited name");
    expect(c.custom).toMatchObject({ profession: "driver", "ghl:Something Else": "keep me" });
    expect(c.externalId).toBe("gc1");
  });
});
