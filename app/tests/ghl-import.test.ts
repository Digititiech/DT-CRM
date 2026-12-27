import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { appUrl, ownerDb, resetData, CO, OTHER_CO } from "./helpers";
import * as s from "../src/db/schema";
import { seedDefaults } from "../src/db/seed-defaults";
import { GhlClient } from "../src/import/ghl-client";
import { documentsKey, importContacts, importDocuments, importMessages, importOpportunities, importUsers, loadFieldNames, loadLocation } from "../src/import/ghl-import";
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
    const [prog] = await db.select().from(s.setting).where(eq(s.setting.key, "ghl_import_messages:loc1"));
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

/** A second GoHighLevel company with its own pipelines, sharing one customer and one user with the first. */
function otherLocation(id: string, name: string | null) {
  const f: typeof fetch = async (input, init) => {
    const { pathname: p } = new URL(String(input));
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (p === `/locations/${id}`) return name ? json({ location: { name } }) : new Response("no scope", { status: 403 });
    if (p.endsWith("/customFields")) return json({ customFields: [{ id: "x1", name: "Profession" }] });
    if (p === "/users/") return json({ users: [{ id: `${id}-U`, name: "Shared Person", email: "agent1@x.test" }] });
    if (p === "/contacts/search")
      return JSON.parse(String(init?.body)).searchAfter
        ? json({ contacts: [] })
        : json({
            contacts: [
              { id: `${id}-c1`, contactName: "Same customer", phone: "+971501112222", assignedTo: `${id}-U`, customFields: [{ id: "x1", value: "Maid" }] },
              { id: `${id}-c2`, contactName: "Mail only", email: "Buyer@Shop.test" },
            ],
          });
    if (p === "/opportunities/pipelines") return json({ pipelines: [{ id: "PX", name: "Projects", stages: [{ id: "a", name: "Lead" }, { id: "b", name: "Site visit" }] }] });
    if (p === "/opportunities/search") return json({ opportunities: [{ id: `${id}-o1`, name: "Villa", pipelineId: "PX", pipelineStageId: "b", contactId: `${id}-c1`, status: "open", updatedAt: recent }], meta: {} });
    if (p === "/conversations/messages/export") return json({ messages: [{ id: `${id}-m1`, contactId: `${id}-c1`, direction: "inbound", body: "older", dateAdded: "2025-01-01T10:00:00Z" }] });
    return new Response("not found", { status: 404 });
  };
  return new GhlClient("tok", id, f, "https://ghl.test");
}

describe("several GoHighLevel companies into one company", () => {
  const all = async (d: typeof db, ghl: GhlClient, typed?: string) => {
    const loc = await loadLocation(ghl, typed, quiet);
    const names = await loadFieldNames(ghl);
    await importUsers(d, ghl, quiet);
    await importContacts(d, ghl, names, quiet, loc);
    const o = await importOpportunities(d, ghl, names, quiet, undefined, loc);
    await importMessages(d, ghl, quiet);
    return { loc, o };
  };

  it("labels every record with its company, mirrors its pipelines and never skips its messages", async () => {
    await all(db, fakeGhl().ghl, "First Co");
    const { loc, o } = await all(db, otherLocation("loc2", "Second Co"));
    expect(loc).toEqual({ id: "loc2", name: "Second Co", known: false });
    expect(o).toMatchObject({ imported: 1, skippedPipeline: 0 });

    const contacts = await db.select().from(s.contact);
    const shared = contacts.find((c) => c.phone === "971501112222")!;
    expect((shared.custom as { ghl_company: string[] }).ghl_company).toEqual(["loc1", "loc2"]);
    expect(contacts.find((c) => c.phone === "email:buyer@shop.test")).toMatchObject({ dnd: true, custom: { ghl_company: ["loc2"] } });

    const [type] = await db.select().from(s.workItemType).where(eq(s.workItemType.key, "ghl_px"));
    expect(type.nameAr).toBe("Projects - Second Co");
    const card = (await db.select().from(s.workItem)).find((w) => w.externalId === "ghl:loc2-o1")!;
    expect(card).toMatchObject({ typeId: type.id, stage: "b", data: { ghl_company: "loc2" } });

    // dated before the first company's last message: still imported
    const m = (await db.select().from(s.message)).find((x) => x.externalId === "ghl:loc2-m1");
    expect(m?.origin).toBe("ghl:loc2");
    const [fields] = await db.select().from(s.setting).where(eq(s.setting.key, "contact_fields"));
    const f = (fields.value as { key: string; options?: { labelAr: string }[] }[]).find((x) => x.key === "ghl_company")!;
    expect(f.options?.map((x) => x.labelAr)).toEqual(["First Co", "Second Co"]);

    const n = [await db.$count(s.contact), await db.$count(s.workItem), await db.$count(s.message), await db.$count(s.user)];
    await all(db, otherLocation("loc2", "Second Co"));
    expect([await db.$count(s.contact), await db.$count(s.workItem), await db.$count(s.message), await db.$count(s.user)]).toEqual(n);
  });

  it("imports into a second company whose history and users collide with the first (as the restricted role)", async () => {
    await all(db, fakeGhl().ghl);
    const pool = new Pool({ connectionString: appUrl, max: 2, options: `-c app.role=system -c app.company_id=${OTHER_CO}` });
    const other = drizzle(pool, { schema: s }) as unknown as typeof db;
    try {
      const { loc, o } = await all(other, otherLocation("loc3", null));
      expect(loc.name).toBe("loc3");
      expect(o.imported).toBe(1);
      const [u] = await other.select().from(s.user);
      expect(u).toMatchObject({ name: "Shared Person", email: "loc3-u@import.invalid", active: false });
      expect((await other.select().from(s.contact)).find((c) => c.phone === "971501112222")?.ownerUserId).toBe(u.id);
      expect(await other.$count(s.message)).toBe(1);
      const before = await other.$count(s.user);
      await all(other, otherLocation("loc3", null));
      expect(await other.$count(s.user)).toBe(before);
    } finally {
      await pool.end();
    }
  });
});

describe("documents in file fields", () => {
  it("opens each customer and card, keeps the links, and picks up where it stopped", async () => {
    const link = (x: string) => ({ [x]: { url: `https://services.leadconnectorhq.com/documents/download/${x}`, meta: { size: 1048576 } } });
    const opened: string[] = [];
    let down = false;
    const f: typeof fetch = async (input) => {
      const { hostname, pathname: p } = new URL(String(input));
      const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
      if (hostname === "services.leadconnectorhq.com") return new Response("x", { status: 206 });
      if (p.endsWith("/customFields")) return json({ customFields: [{ id: "doc", name: "Sponsor Documents", dataType: "FILE_UPLOAD" }, { id: "txt", name: "Note", dataType: "TEXT" }] });
      opened.push(p);
      if (down && p === "/contacts/c3") return json({ message: "bad token" }, 401);
      if (p === "/contacts/c1") return json({ contact: { customFields: [{ id: "doc", value: link("d1") }, { id: "txt", value: "https://services.leadconnectorhq.com/x" }] } });
      if (p === "/contacts/c2") return json({ message: "gone" }, 404);
      if (p === "/opportunities/o1") return json({ opportunity: { customFields: [{ id: "doc", fieldValueFiles: [link("d2")] }] } });
      return json({ contact: {} });
    };
    const ghl = new GhlClient("tok", "loc1", f, "https://ghl.test");
    const ids: string[] = [];
    for (const [i, x] of ["c1", "c2", "c3", "zz"].entries()) {
      const [c] = await db.insert(s.contact).values({ phone: `97150000000${i}`, custom: x === "zz" ? { ghl_company: ["other"] } : { "ghl:Kept": 1 } }).returning();
      ids.push(c.id);
      await db.insert(s.importMap).values({ source: "ghl", kind: "contact", externalId: x, internalId: c.id });
    }
    const [type] = await db.select().from(s.workItemType).limit(1);
    await db.insert(s.workItem).values({ typeId: type.id, contactId: ids[0], stage: "new", externalId: "ghl:o1", data: {} });

    down = true;
    await expect(importDocuments(db, ghl, quiet, { paceMs: 0, batch: 2 })).rejects.toThrow(/401/);
    expect(await db.$count(s.setting, eq(s.setting.key, documentsKey("loc1")))).toBe(1);
    down = false;
    opened.length = 0;
    const lines: string[] = [];
    const r = await importDocuments(db, ghl, (m) => lines.push(m), { paceMs: 0, batch: 2 });
    expect(r).toEqual({ checked: 4, records: 2, files: 2, knownMB: 2, unreadable: 1 });
    expect(opened).toEqual(["/contacts/c3", "/opportunities/o1"]); // not c1, c2 again, nor another location's customer
    const [c1] = await db.select().from(s.contact).where(eq(s.contact.id, ids[0]));
    expect(c1.custom).toMatchObject({ "ghl:Kept": 1, "ghl:Sponsor Documents": link("d1") });
    expect(c1.custom).not.toHaveProperty("ghl:Note");
    const [card] = await db.select().from(s.workItem);
    expect(card.data).toEqual({ "ghl:Sponsor Documents": [link("d2")] });
    expect(await db.$count(s.setting, eq(s.setting.key, documentsKey("loc1")))).toBe(0);
    expect(lines.join()).not.toContain("documents/download");
  });
});
