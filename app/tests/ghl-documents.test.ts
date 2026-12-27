import { afterAll, beforeEach, expect, it } from "vitest";
import { appDb, ownerDb, resetData, CO, OTHER_CO } from "./helpers";
import { docLinks, estimatedBytes, ghlDocumentInventory } from "../src/lib/platform/ghl-documents";

const app = appDb();
const owner = ownerDb();
beforeEach(() => resetData(owner.pool));
afterAll(async () => {
  await app.pool.end();
  await owner.pool.end();
});
const U = "https://services.leadconnectorhq.com/documents/download/";

it("finds document links in every shape GoHighLevel uses, and nothing else", () => {
  expect(docLinks({ a1: { url: U + "x", meta: { size: 500, originalname: "id.pdf" }, documentId: "x" } })).toEqual([{ url: U + "x", size: 500 }]);
  expect(docLinks([U + "a", U + "b", U + "a"])).toHaveLength(2);
  expect(docLinks(JSON.stringify({ z: { url: U + "c" } }))).toEqual([{ url: U + "c", size: null }]);
  expect(docLinks("see https://example.com/x and https://leadconnectorhq.com.evil.test/x")).toEqual([]);
});

it("counts a company's own documents once each and samples whether they open", async () => {
  const doc = (id: string, size?: number) => JSON.stringify({ "ghl:Sponsor Documents": { [id]: { url: U + id, ...(size ? { meta: { size } } : {}) } }, "ghl:Note": "https://maps.example.com" });
  await owner.pool.query(`INSERT INTO contact (company_id, phone, custom) VALUES ($1,'971500000001',$2), ($1,'971500000002',$3), ($4,'971500000003',$5)`, [CO, doc("a", 1000), doc("b"), OTHER_CO, doc("other")]);
  const calls: string[] = [];
  const fake = (async (u: string) => (calls.push(u), u.endsWith("/b") ? new Response("no", { status: 401 }) : new Response("x", { status: 206, headers: { "content-range": "bytes 0-0/3000" } }))) as unknown as typeof fetch;
  const d = await ghlDocumentInventory(CO, { db: app.db, fetch: fake });
  expect(d).toMatchObject({ files: 2, records: 2, knownBytes: 1000, knownSizes: 1, fields: [{ of: "contact", name: "Sponsor Documents", files: 2, records: 2 }] });
  expect(d.sample).toEqual({ tried: 2, opened: 1, avgBytes: 3000, statuses: { "206": 1, "401": 1 } });
  expect(estimatedBytes(d)).toBe(4000);
  expect(calls.some((c) => c.includes("other"))).toBe(false);
});
