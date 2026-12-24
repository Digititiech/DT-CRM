import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { subscribePush, deliverPush, setPushPref, getPushState, unsubscribePush } from "../src/lib/push/service";

const app = appDb();
const owner = ownerDb();
const ali = { kind: "user", userId: "ali", role: "agent", companyId: CO } as const;
const sara = { kind: "user", userId: "sara", role: "agent", companyId: CO } as const;
const sub = (n: string) => ({ endpoint: `https://push.example/${n}`, keys: { p256dh: "p", auth: "a" } });
const NOW = new Date("2026-12-25T10:00:00Z");

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ('ali','ali','a@x.test','agent',$1), ('sara','sara','s@x.test','agent',$1)`, [CO]);
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});
const note = (user: string, kind: string, minsAgo = 1) =>
  owner.pool.query(`INSERT INTO notification (company_id, user_id, kind, title, created_at) VALUES ($1,$2,$3,'hello', $4::timestamptz - make_interval(mins => $5))`, [CO, user, kind, NOW.toISOString(), minsAgo]);

describe("push", () => {
  it("pushes new notifications to the user's devices once, by preference", async () => {
    await subscribePush(ali, sub("phone"), "iPhone");
    await subscribePush(ali, sub("laptop"));
    const sent: string[] = [];
    const send = async (x: { endpoint: string }, p: string) => void sent.push(`${x.endpoint}|${JSON.parse(p).title}`);
    await note("ali", "contact_assigned");
    await note("ali", "stage_changed");
    await note("ali", "mention", 60); // too old: skipped
    await note("sara", "mention"); // no device
    expect(await deliverPush(CO, app.db, { send, now: () => NOW })).toBe(4);
    expect(await deliverPush(CO, app.db, { send, now: () => NOW })).toBe(0);
    await setPushPref(ali, "important");
    await note("ali", "stage_changed");
    await note("ali", "transfer");
    expect(await deliverPush(CO, app.db, { send, now: () => NOW })).toBe(2);
    await setPushPref(ali, "off");
    await note("ali", "transfer");
    expect(await deliverPush(CO, app.db, { send, now: () => NOW })).toBe(0);
  });

  it("a device is one user's at a time; dead endpoints are removed", async () => {
    await subscribePush(ali, sub("shared"));
    await subscribePush(sara, sub("shared"));
    expect((await getPushState(ali)).devices).toHaveLength(0);
    expect((await getPushState(sara)).devices).toHaveLength(1);
    await note("sara", "transfer");
    const send = async () => { throw Object.assign(new Error("gone"), { statusCode: 410 }); };
    await deliverPush(CO, app.db, { send, now: () => NOW });
    expect((await getPushState(sara)).devices).toHaveLength(0);
    await subscribePush(sara, sub("x"));
    await unsubscribePush(sara, sub("x").endpoint);
    expect((await getPushState(sara)).devices).toHaveLength(0);
  });
});
