import { createHmac } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appDb, CO, OTHER_CO, ownerDb, resetData } from "./helpers";
import { getPool, withActor, withSystem, type Actor } from "../src/db/client";
import * as s from "../src/db/schema";
import { metaAppSecret, metaAppStatus, moduleAccess, saveMetaApp } from "../src/lib/meta/app";
import { channelStates, lastChecks, registerPageWebhook, selfTest } from "../src/lib/meta/setup";
import { setGraphFetchForTests } from "../src/lib/meta/graph";
import { processEvents, storeEvents } from "../src/lib/meta/queue";
import { splitWebhook } from "../src/lib/meta/webhook";
import { DAY_MS, maySend, replyWindow, WEEK_MS } from "../src/lib/meta/window";
import { GET, POST } from "../src/app/api/meta/webhook/route";

const app = appDb();
const owner = ownerDb();
const SECRET = "0123456789abcdef0123456789abcdef";
const boss: Actor = { kind: "user", userId: "boss", role: "admin", companyId: CO };
const agent: Actor = { kind: "user", userId: "ali", role: "agent", companyId: CO };

beforeAll(() => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef";
});
beforeEach(async () => {
  await resetData(owner.pool);
  await owner.pool.query(`DELETE FROM meta_event; DELETE FROM platform_setting WHERE key IN ('meta_app', 'meta_webhook_checks')`);
});
afterAll(async () => {
  await owner.pool.query(`DELETE FROM platform_setting WHERE key = 'meta_app'`);
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

const link = (companyId: string, kind: "page" | "instagram" | "whatsapp", externalId: string) =>
  withSystem(companyId, async (tx) => {
    const [c] = await tx.insert(s.metaConnection).values({ metaUserId: `u-${externalId}`, tokenSealed: "sealed" }).returning();
    return (await tx.insert(s.metaAsset).values({ connectionId: c.id, kind, externalId, name: externalId, tokenSealed: "sealed" }).returning())[0];
  }, app.db);
const dm = (mid: string, page = "P1") => ({ object: "page", entry: [{ id: page, time: 1, messaging: [{ sender: { id: "C1" }, recipient: { id: page }, timestamp: 1, message: { mid, text: "سلام" } }] }] });

describe("reply window", () => {
  const t0 = new Date("2026-12-30T10:00:00Z");
  const at = (ms: number) => new Date(t0.getTime() + ms);
  const ig = { channel: "instagram", lastInboundAt: t0, humanAgent: true } as const;

  it("24 hours free, then an employee only with the tag, then nothing", () => {
    expect(replyWindow(ig, at(DAY_MS - 1))).toEqual({ state: "open", until: at(DAY_MS), autoUntil: at(DAY_MS) });
    expect(replyWindow(ig, at(DAY_MS))).toEqual({ state: "human", until: at(WEEK_MS), autoUntil: null });
    expect(replyWindow(ig, at(WEEK_MS)).state).toBe("closed");
    expect(replyWindow({ ...ig, humanAgent: false }, at(DAY_MS)).state).toBe("closed");
  });
  it("nothing automatic after 24 hours, and never with the human tag", () => {
    for (const adStartedAt of [null, t0])
      for (const humanAgent of [true, false])
        for (let h = 0; h <= 200; h++) {
          const r = maySend({ ...ig, humanAgent, adStartedAt }, "auto", {}, at(h * 3600e3));
          expect(r.ok, `${h}h`).toBe(h < 24);
          if (r.ok) expect(r.tag).toBeNull();
        }
  });
  it("from an ad: the employee has 7 days from the first message, without the tag", () => {
    const ad = { ...ig, humanAgent: false, adStartedAt: t0 };
    expect(maySend(ad, "human", {}, at(6 * DAY_MS))).toEqual({ ok: true, tag: null });
    expect(maySend(ad, "human", {}, at(WEEK_MS))).toEqual({ ok: false, reason: "window_closed" });
    // They wrote again on day 5: the tag period counts from that message.
    expect(maySend({ ...ad, humanAgent: true, lastInboundAt: at(5 * DAY_MS) }, "human", {}, at(8 * DAY_MS))).toEqual({ ok: true, tag: "HUMAN_AGENT" });
  });
  it("nobody writes first on Instagram or Messenger; official WhatsApp needs a template outside the window", () => {
    expect(maySend({ ...ig, lastInboundAt: null }, "human")).toEqual({ ok: false, reason: "never_wrote" });
    const wa = { channel: "whatsapp_meta", lastInboundAt: t0, humanAgent: true } as const;
    expect(maySend(wa, "human", {}, at(1000)).ok).toBe(true);
    expect(maySend(wa, "human", {}, at(DAY_MS))).toEqual({ ok: false, reason: "template_needed" });
    expect(maySend(wa, "auto", { template: true }, at(DAY_MS)).ok).toBe(true);
    expect(maySend({ ...wa, lastInboundAt: null }, "human", { template: true }).ok).toBe(true);
    expect(maySend(ig, "human", { template: true }, at(WEEK_MS)).ok).toBe(false);
  });
});

describe("events from Meta", () => {
  it("splits one delivery into events with a key of their own", () => {
    const ev = splitWebhook({
      object: "whatsapp_business_account",
      entry: [{ id: "WABA", changes: [{ field: "messages", value: { metadata: { phone_number_id: "N1" }, messages: [{ id: "w1" }, { id: "w2" }], statuses: [{ id: "w0", status: "sent" }, { id: "w0", status: "read" }] } }] }],
    })!;
    expect(ev.map((e) => [e.assetId, e.type])).toEqual([["N1", "message"], ["N1", "message"], ["N1", "status"], ["N1", "status"]]);
    expect(new Set(ev.map((e) => e.key)).size).toBe(4);
    const c = (verb: string) => splitWebhook({ object: "page", entry: [{ id: "P1", changes: [{ field: "feed", value: { item: "comment", comment_id: "c1", verb } }] }] })![0];
    expect(c("add").type).toBe("comment");
    expect(c("add").key).toBe(c("add").key);
    expect(c("add").key).not.toBe(c("edited").key);
    expect(splitWebhook({ object: "user", entry: [] })).toBeNull();
    expect(splitWebhook({ object: "page", entry: [{ id: "P1", messaging: [null, "x"] }] })).toHaveLength(2);
  });

  const post = (body: unknown, sig?: string) => {
    const raw = JSON.stringify(body);
    return POST(new Request("http://x/api/meta/webhook", { method: "POST", body: raw, headers: { "x-hub-signature-256": sig ?? `sha256=${createHmac("sha256", SECRET).update(raw).digest("hex")}` } }));
  };
  it("the address refuses what Meta did not sign, stores what it did, and stores a repeat once", async () => {
    expect((await post(dm("m1"))).status).toBe(401); // no app saved yet
    await saveMetaApp({ appId: "123456789", secret: SECRET, graphVersion: "v24.0" });
    expect((await post(dm("m1"), "sha256=" + "0".repeat(64))).status).toBe(401);
    expect((await post(dm("m1"), "")).status).toBe(401);
    for (let i = 0; i < 3; i++) expect((await post(dm("m1"))).status).toBe(200);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM meta_event`)).rows[0].n).toBe(1);
  });
  it("answers Meta's address check only with our token", async () => {
    const ask = (token: string) => GET(new Request(`http://x/api/meta/webhook?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=77`, { headers: { "User-Agent": "facebookplatform/1.0" } }));
    expect((await ask("")).status).toBe(403);
    await saveMetaApp({ appId: "123456789", secret: SECRET, graphVersion: "v24.0" });
    expect((await ask("wrong")).status).toBe(403);
    const ok = await ask((await metaAppStatus())!.verifyToken);
    expect([ok.status, await ok.text(), ok.headers.get("content-type")]).toEqual([200, "77", "text/plain; charset=utf-8"]);
    // Spaces picked up while copying do not matter; what was sent is never kept, only how it ended.
    expect((await ask(`%20${(await metaAppStatus())!.verifyToken}%0A`)).status).toBe(200);
    const kept = JSON.stringify(await lastChecks());
    expect(kept).toContain("wrong_token");
    expect(kept).not.toContain((await metaAppStatus())!.verifyToken);
  });
  it("the self test passes on our address, and fails on one that redirects, answers JSON or takes any token", async () => {
    const via = (f: (r: Request) => Promise<Response> | Response) => selfTest("https://x.test/api/meta/webhook", ((u: URL, i: RequestInit) => Promise.resolve(f(new Request(u, i)))) as never);
    expect((await via(GET)).reached).toBe(false); // nothing saved yet
    await saveMetaApp({ appId: "123456789", secret: SECRET, graphVersion: "v24.0" });
    expect(await via(GET)).toEqual({ ok: true, right: true, wrong: true, reached: true });
    expect((await via(() => new Response(null, { status: 307 }))).ok).toBe(false);
    const echo = (r: Request) => new URL(r.url).searchParams.get("hub.challenge")!;
    expect((await via((r) => Response.json(Number(echo(r))))).right).toBe(false);
    expect(await via((r) => new Response(echo(r)))).toMatchObject({ ok: false, right: true, wrong: false });
  });
  it("reads Meta's subscriptions and registers Messenger without showing the token or the secret", async () => {
    await saveMetaApp({ appId: "123456789", secret: SECRET, graphVersion: "v24.0" });
    const calls: { url: string; body: string }[] = [];
    setGraphFetchForTests(async (u, i) => {
      calls.push({ url: String(u), body: String(i?.body ?? "") });
      return Response.json(i?.method === "POST" ? { success: true } : { data: [{ object: "page", callback_url: "https://x.test/w", active: true, fields: [{ name: "messages" }] }] });
    });
    try {
      const st = await channelStates("https://x.test/w");
      expect(st.channels[0]).toMatchObject({ object: "page", active: true, ourAddress: true });
      expect(st.channels[0].missing).toContain("feed");
      expect(st.channels[2]).toMatchObject({ object: "whatsapp_business_account", active: false });
      await registerPageWebhook("https://x.test/w");
      expect(new URLSearchParams(calls[1].body).get("object")).toBe("page");
      expect(calls.map((c) => c.url).join()).not.toMatch(new RegExp(`${SECRET}|${(await metaAppStatus())!.verifyToken}`));
    } finally {
      setGraphFetchForTests(null);
    }
  });

  it("each event reaches its own company once; a repeat after it is done changes nothing", async () => {
    await link(CO, "page", "P1");
    await link(OTHER_CO, "page", "P2");
    const seen: string[] = [];
    const handle = async (c: string, e: { assetId: string }) => void seen.push(`${c === CO ? "one" : "two"}:${e.assetId}`);
    await storeEvents(splitWebhook(dm("a"))!, app.db);
    await storeEvents(splitWebhook(dm("b", "P2"))!, app.db);
    await storeEvents(splitWebhook(dm("c", "P9"))!, app.db);
    const now = new Date(Date.now() + 1000);
    expect(await processEvents(handle, app.db, 100, now)).toBe(2);
    expect(seen).toEqual(["one:P1", "two:P2"]);
    expect(await storeEvents(splitWebhook(dm("a"))!, app.db)).toBe(0);
    expect(await processEvents(handle, app.db, 100, now)).toBe(0);
    // Not ours: nothing of the customer's words is kept.
    expect((await owner.pool.query(`SELECT status, payload FROM meta_event WHERE asset_external_id = 'P9'`)).rows).toEqual([{ status: "ignored", payload: {} }]);
  });
  it("tries a failed event again later, six times, without writing its text in the error", async () => {
    await link(CO, "page", "P1");
    await storeEvents(splitWebhook(dm("a"))!, app.db);
    let calls = 0;
    const bad = async () => { calls++; throw new Error("سلام token=EAAB"); };
    let t = Date.now() + 1000;
    await processEvents(bad, app.db, 100, new Date(t));
    await processEvents(bad, app.db, 100, new Date(t + 1000)); // too early
    expect(calls).toBe(1);
    for (let i = 0; i < 10; i++) await processEvents(bad, app.db, 100, new Date((t += 3600e3)));
    expect(calls).toBe(6);
    expect((await owner.pool.query(`SELECT status, error FROM meta_event`)).rows).toEqual([{ status: "failed", error: "Error" }]);
  });
  it("two workers at once never handle the same event", async () => {
    await link(CO, "page", "P1");
    for (let i = 0; i < 20; i++) await storeEvents(splitWebhook(dm(`m${i}`))!, app.db);
    const seen: unknown[] = [];
    const h = async (_c: string, e: { payload: Record<string, unknown> }) => void seen.push((e.payload.message as { mid: string }).mid);
    const now = new Date(Date.now() + 1000);
    await Promise.all([processEvents(h, app.db, 10, now), processEvents(h, app.db, 10, now)]);
    expect(new Set(seen).size).toBe(seen.length);
  });
});

describe("links and isolation", () => {
  it("one asset, one company; after it is unlinked another may take it", async () => {
    const a = await link(CO, "instagram", "IG1");
    await expect(link(OTHER_CO, "instagram", "IG1")).rejects.toThrow();
    // Unlinking must wipe the token: the database refuses to keep it.
    await expect(owner.pool.query(`UPDATE meta_asset SET status = 'unlinked', unlinked_at = now() WHERE id = $1`, [a.id])).rejects.toThrow();
    await owner.pool.query(`UPDATE meta_asset SET status = 'unlinked', unlinked_at = now(), token_sealed = NULL WHERE id = $1`, [a.id]);
    expect((await owner.pool.query(`SELECT app.company_of_meta('instagram', 'IG1') c`)).rows[0].c).toBeNull();
    await link(OTHER_CO, "instagram", "IG1");
  });
  it("only the company's own admin reads its links; nobody inside a company reads the raw events", async () => {
    await link(CO, "page", "P1");
    await storeEvents(splitWebhook(dm("a"))!, app.db);
    const read = (a: Actor) => withActor(a, async (tx) => [(await tx.select().from(s.metaAsset)).length, (await tx.select().from(s.metaConnection)).length], app.db);
    expect(await read(boss)).toEqual([1, 1]);
    expect(await read(agent)).toEqual([0, 0]);
    expect(await read({ ...boss, companyId: OTHER_CO } as Actor)).toEqual([0, 0]);
    expect(await withActor(boss, async (tx) => (await tx.execute(`SELECT 1 FROM meta_event`)).rows.length, app.db)).toBe(0);
  });
});

describe("the platform's Meta app", () => {
  it("keeps the secret sealed, never moves it to another app, and opens modules only when approved or for testers", async () => {
    expect(moduleAccess(await metaAppStatus(), "messages", CO)).toBe("not_set_up");
    await saveMetaApp({ appId: "123456789", secret: SECRET, graphVersion: "v24.0", testers: [CO] });
    expect((await owner.pool.query(`SELECT value::text v FROM platform_setting WHERE key = 'meta_app'`)).rows[0].v).not.toContain(SECRET);
    expect(JSON.stringify(await metaAppStatus())).not.toContain(SECRET);
    expect(await metaAppSecret()).toBe(SECRET);
    await saveMetaApp({ appId: "123456789", graphVersion: "v24.0", approved: ["comments"] });
    expect(await metaAppSecret()).toBe(SECRET);
    const st = await metaAppStatus();
    expect([moduleAccess(st, "messages", CO), moduleAccess(st, "messages", OTHER_CO), moduleAccess(st, "comments", OTHER_CO)]).toEqual(["ready", "waiting_approval", "ready"]);
    await expect(saveMetaApp({ appId: "987654321", graphVersion: "v24.0" })).rejects.toThrow("secret");
  });
});
