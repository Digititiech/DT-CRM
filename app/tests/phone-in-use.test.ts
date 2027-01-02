import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appDb, CO, OTHER_CO, ownerDb, resetData } from "./helpers";
import { getPool, withSystem } from "../src/db/client";
import { claimPhone, refreshStatus, startLinking, unlinkNumber } from "../src/lib/admin/numbers";
import { ingestEvent } from "../src/lib/inbox/ingest";
import { checkConnections } from "../src/lib/monitor/connections";
import { setMessagingForTests } from "../src/lib/messaging";
import type { MessagingProvider } from "../src/lib/messaging/types";

/** One phone works in one company at a time (owner, 2027-01-02). */
const app = appDb();
const owner = ownerDb();
const q = async (text: string, v: unknown[] = []) => (await owner.pool.query(text, v)).rows;
const A = { kind: "user", userId: "a", role: "admin", companyId: CO } as const, B = { kind: "user", userId: "b", role: "admin", companyId: OTHER_CO } as const;
const PHONE = "971500000001";
/** What the provider holds: device id -> the phone signed in on it. */
const devices = new Map<string, string | null>();
const fake = {
  createDevice: async (d: string) => void devices.set(d, null),
  deleteDevice: async (d: string) => void devices.delete(d),
  getLoginQr: async () => ({ qrImage: Buffer.from("x"), validForSeconds: 30 }),
  getStatus: async (d: string) => ({ connected: devices.has(d), loggedIn: !!devices.get(d), phone: devices.get(d) ?? undefined }),
} as unknown as MessagingProvider;
const add = async (co: string, label: string) => (await q(`INSERT INTO whatsapp_number (company_id, label, type) VALUES ($1,$2,'sales') RETURNING id`, [co, label]))[0].id as string;
const row = async (id: string) => (await q(`SELECT phone, status, device_id IS NOT NULL AS device, link_refused FROM whatsapp_number WHERE id = $1`, [id]))[0];
const link = async (a: typeof A | typeof B, id: string, phone = PHONE) => { await startLinking(a, id); devices.set(id, phone); return refreshStatus(a, id); };
const message = (co: string, deviceId: string, id: string, devicePhone: string | null = PHONE) => withSystem(co, (tx) => ingestEvent(tx, { type: "message", deviceId, devicePhone, externalId: id, contactPhone: "971509990001", contactLid: null, contactName: "x", fromMe: false, at: new Date(), body: "hi", media: null }), app.db);
let mine: string, theirs: string;

beforeAll(() => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  process.env.GOWA_WEBHOOK_SECRET = "s";
  setMessagingForTests(fake);
});
beforeEach(async () => {
  await resetData(owner.pool);
  devices.clear();
  await q(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ('a','a','a@x.test','admin',$1),('b','b','b@x.test','admin',$2)`, [CO, OTHER_CO]);
  mine = await add(CO, "mine");
  theirs = await add(OTHER_CO, "theirs");
  expect(await link(A, mine)).toBe("connected");
});
afterAll(async () => {
  setMessagingForTests(null);
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("a phone linked in another company", () => {
  it("is refused and cut at once: nothing comes in, the first company is untouched, the log names nobody", async () => {
    await startLinking(B, theirs);
    devices.set(theirs, PHONE);
    // Messages that arrive before the page asks are not kept either, whether or not the event names the phone.
    expect(await message(OTHER_CO, theirs, "m1")).toMatchObject({ kind: "ignored" });
    expect(await message(OTHER_CO, theirs, "m2", null)).toMatchObject({ kind: "ignored" });
    expect(await refreshStatus(B, theirs)).toBe("in_use");
    expect(await row(theirs)).toEqual({ phone: null, status: "disconnected", device: false, link_refused: "in_use" });
    expect(devices.has(theirs)).toBe(false);
    expect(await refreshStatus(B, theirs)).toBe("in_use"); // a page that asks again is told the same
    expect(await row(mine)).toMatchObject({ phone: PHONE, status: "connected", device: true });
    expect(await q(`SELECT 1 FROM contact UNION ALL SELECT 1 FROM message UNION ALL SELECT 1 FROM whatsapp_lid`)).toHaveLength(0);
    expect(await q(`SELECT company_id, data FROM audit_log WHERE action = 'link_refused'`)).toEqual([{ company_id: OTHER_CO, data: { reason: "in_use" } }]);
  });
  it("is refused by the worker too, when the page was closed right after scanning", async () => {
    await startLinking(B, theirs);
    devices.set(theirs, PHONE);
    expect(await checkConnections(fake, app.db)).toEqual([]);
    expect(await row(theirs)).toMatchObject({ device: false, link_refused: "in_use" });
    expect(await q(`SELECT 1 FROM notification`)).toHaveLength(0);
  });
  it("can move once the first company unlinks it, and then the first one is the one refused", async () => {
    await unlinkNumber(A, mine);
    expect(await link(B, theirs)).toBe("connected");
    expect(await row(theirs)).toEqual({ phone: PHONE, status: "connected", device: true, link_refused: null });
    expect((await message(OTHER_CO, theirs, "m1")).kind).toBe("message");
    expect(await link(A, mine)).toBe("in_use");
  });
  it("a short outage does not cost a company its number; one removed on the phone is free after 15 minutes", async () => {
    await q(`UPDATE whatsapp_number SET status = 'disconnected', last_status_at = now() - interval '5 minutes' WHERE id = $1`, [mine]);
    expect(await link(B, theirs)).toBe("in_use");
    await q(`UPDATE whatsapp_number SET last_status_at = now() - interval '16 minutes' WHERE id = $1`, [mine]);
    expect(await link(B, theirs)).toBe("connected");
  });
  it("two companies scanning at the same moment: only one gets it", async () => {
    await unlinkNumber(A, mine);
    for (const [a, id] of [[A, mine], [B, theirs]] as const) { await startLinking(a, id); devices.set(id, PHONE); }
    await Promise.all([refreshStatus(A, mine), refreshStatus(B, theirs)]);
    expect((await q(`SELECT 1 FROM whatsapp_number WHERE status = 'connected' AND phone = $1`, [PHONE])).length).toBe(1);
  });
});

it("another number of the same company with that phone: its own message; and no company can claim for another's number", async () => {
  const second = await add(CO, "second");
  expect(await link(A, second)).toBe("own");
  expect(await row(second)).toMatchObject({ device: false, link_refused: "own" });
  await unlinkNumber(A, mine);
  expect(await withSystem(OTHER_CO, (tx) => claimPhone(tx, mine, "971500000077"), app.db)).toBe("own");
  expect((await row(mine)).phone).toBe(PHONE);
});
it("a working number that reconnects, and one that is relinked with another phone, go on as before", async () => {
  await q(`UPDATE whatsapp_number SET status = 'disconnected' WHERE id = $1`, [mine]);
  expect((await checkConnections(fake, app.db)).map((c) => c.to)).toEqual(["connected"]);
  await unlinkNumber(A, mine);
  expect(await link(A, mine, "971500000099")).toBe("connected");
  expect((await row(mine)).phone).toBe("971500000099");
});
