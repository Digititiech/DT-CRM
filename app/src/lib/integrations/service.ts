import { createHmac, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { and, asc, desc, eq, lte, sql } from "drizzle-orm";
import { getDb, withActor, withSystem, type Actor, type Db, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { seal, sha256, unseal } from "@/lib/crypto/seal";
import { API_SCOPES, WEBHOOK_EVENTS, integrationByKey, type ApiScope } from "./catalog";

const PURPOSE = "webhook-secret";
const admin = (a: Actor) => {
  if (a.kind === "user" && a.role !== "admin") throw new Error("only company admins manage integrations");
};

/* ---------------------------------------------------------------- API keys */

/** Creates an API key; the full key is returned once and only its hash is kept. */
export async function createApiKey(actor: Actor, v: { name: string; scopes: string[] }) {
  admin(actor);
  const scopes = v.scopes.filter((x): x is ApiScope => (API_SCOPES as readonly string[]).includes(x));
  if (!v.name.trim()) throw new Error("name required");
  if (!scopes.length) throw new Error("choose at least one permission");
  const { isDemoCompany, DEMO_REFUSED } = await import("@/lib/platform/demo");
  if (await isDemoCompany(actor.companyId)) throw new Error(DEMO_REFUSED);
  const token = `dtk_${randomBytes(24).toString("base64url")}`;
  await withActor(actor, async (tx) => {
    await tx.insert(s.apiKey).values({ name: v.name.trim().slice(0, 80), prefix: token.slice(0, 10), hash: sha256(token), scopes, createdBy: actor.kind === "user" ? actor.userId : null });
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "api_key", entityId: token.slice(0, 10), action: "created", data: { name: v.name, scopes } });
  });
  return token;
}

export async function listApiKeys(actor: Actor) {
  admin(actor);
  return withActor(actor, (tx) => tx.select({ id: s.apiKey.id, name: s.apiKey.name, prefix: s.apiKey.prefix, scopes: s.apiKey.scopes, createdAt: s.apiKey.createdAt, lastUsedAt: s.apiKey.lastUsedAt, revokedAt: s.apiKey.revokedAt }).from(s.apiKey).orderBy(desc(s.apiKey.createdAt)));
}

export async function revokeApiKey(actor: Actor, id: string) {
  admin(actor);
  await withActor(actor, async (tx) => {
    await tx.update(s.apiKey).set({ revokedAt: new Date() }).where(eq(s.apiKey.id, id));
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "api_key", entityId: id, action: "revoked" });
  });
}

/** Resolves a Bearer token to its company and permissions (live companies only, never the demo). */
export async function authenticateApiKey(token: string, db: Db = getDb()) {
  if (!/^dtk_[\w-]{20,}$/.test(token)) return null;
  const r = (await db.execute<{ key_id: string; company_id: string; scopes: string[] }>(sql`select * from app.api_key_lookup(${sha256(token)})`)).rows[0];
  if (!r) return null;
  await withSystem(r.company_id, (tx) => tx.update(s.apiKey).set({ lastUsedAt: new Date() }).where(eq(s.apiKey.id, r.key_id)), db);
  return { keyId: r.key_id, companyId: r.company_id, scopes: r.scopes as ApiScope[] };
}

/* ---------------------------------------------------------------- webhooks */

const PRIVATE = [/^10\./, /^127\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./, /^0\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^::1$/, /^f[cd]/i, /^fe80/i, /^::ffff:(10|127|192\.168|169\.254)\./i];

/**
 * A webhook may only call a public https address: never this server, its internal network,
 * or cloud metadata. Checked when saved and again before every delivery (DNS can change).
 */
export async function assertPublicUrl(raw: string) {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("enter a full address starting with https://");
  }
  if (u.protocol !== "https:") throw new Error("the address must start with https://");
  if (u.username || u.password) throw new Error("the address must not contain a user name or password");
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || /\.(local|internal|localhost|lan)$/.test(host) || !host.includes(".") && !isIP(host)) throw new Error("the address must be on the public internet");
  const addrs = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
  if (!addrs.length) throw new Error("this address could not be found");
  if (addrs.some((a) => PRIVATE.some((re) => re.test(a)))) throw new Error("the address must be on the public internet");
  return u.toString();
}

const cleanEvents = (e: string[]) => [...new Set(e.filter((x) => (WEBHOOK_EVENTS as readonly string[]).includes(x)))];

export async function createWebhook(actor: Actor, v: { name: string; url: string; events: string[] }) {
  admin(actor);
  const { isDemoCompany, DEMO_REFUSED } = await import("@/lib/platform/demo");
  if (await isDemoCompany(actor.companyId)) throw new Error(DEMO_REFUSED);
  const url = await assertPublicUrl(v.url.trim());
  const events = cleanEvents(v.events);
  if (!events.length) throw new Error("choose at least one event");
  const secret = `whsec_${randomBytes(24).toString("base64url")}`;
  const [row] = await withActor(actor, (tx) =>
    tx.insert(s.webhookEndpoint).values({ name: v.name.trim().slice(0, 80) || new URL(url).hostname, url, events, secretSealed: seal(secret, PURPOSE) }).returning({ id: s.webhookEndpoint.id }),
  );
  return { id: row.id, secret };
}

export async function updateWebhook(actor: Actor, id: string, v: { name?: string; url?: string; events?: string[]; active?: boolean }) {
  admin(actor);
  const set: Partial<typeof s.webhookEndpoint.$inferInsert> = {};
  if (v.url !== undefined) set.url = await assertPublicUrl(v.url.trim());
  if (v.name !== undefined) set.name = v.name.trim().slice(0, 80);
  if (v.events !== undefined) {
    set.events = cleanEvents(v.events);
    if (!set.events.length) throw new Error("choose at least one event");
  }
  if (v.active !== undefined) Object.assign(set, { active: v.active, ...(v.active ? { failures: 0 } : {}) });
  await withActor(actor, (tx) => tx.update(s.webhookEndpoint).set(set).where(eq(s.webhookEndpoint.id, id)));
}

export async function rotateWebhookSecret(actor: Actor, id: string) {
  admin(actor);
  const secret = `whsec_${randomBytes(24).toString("base64url")}`;
  await withActor(actor, (tx) => tx.update(s.webhookEndpoint).set({ secretSealed: seal(secret, PURPOSE) }).where(eq(s.webhookEndpoint.id, id)));
  return secret;
}

export async function deleteWebhook(actor: Actor, id: string) {
  admin(actor);
  await withActor(actor, (tx) => tx.delete(s.webhookEndpoint).where(eq(s.webhookEndpoint.id, id)));
}

export async function listWebhooks(actor: Actor) {
  admin(actor);
  return withActor(actor, async (tx) => {
    const eps = await tx.select().from(s.webhookEndpoint).orderBy(asc(s.webhookEndpoint.createdAt));
    const recent = eps.length
      ? await tx
          .select({ id: s.webhookDelivery.id, endpointId: s.webhookDelivery.endpointId, event: s.webhookDelivery.event, status: s.webhookDelivery.status, attempts: s.webhookDelivery.attempts, responseCode: s.webhookDelivery.responseCode, error: s.webhookDelivery.error, createdAt: s.webhookDelivery.createdAt })
          .from(s.webhookDelivery)
          .orderBy(desc(s.webhookDelivery.createdAt))
          .limit(40)
      : [];
    return eps.map(({ secretSealed, ...e }) => ({ ...e, hasSecret: !!secretSealed, deliveries: recent.filter((d) => d.endpointId === e.id).slice(0, 10) }));
  });
}

/** Queues a test event to one endpoint. */
export async function testWebhook(actor: Actor, id: string) {
  admin(actor);
  await withActor(actor, (tx) => tx.insert(s.webhookDelivery).values({ endpointId: id, event: "ping", payload: { message: "Test from DT-CRM" } }));
}

/**
 * Called by the automation worker for every new event: one delivery per active endpoint that
 * listens to it, with a snapshot of the customer and card so receivers need no second call.
 */
export async function queueWebhooks(tx: Tx, event: string, payload: Record<string, unknown>) {
  const eps = await tx.select({ id: s.webhookEndpoint.id }).from(s.webhookEndpoint).where(and(eq(s.webhookEndpoint.active, true), sql`${event} = ANY(${s.webhookEndpoint.events})`));
  if (!eps.length) return 0;
  const data = await snapshot(tx, payload);
  await tx.insert(s.webhookDelivery).values(eps.map((e) => ({ endpointId: e.id, event, payload: data })));
  return eps.length;
}

async function snapshot(tx: Tx, p: Record<string, unknown>) {
  const out: Record<string, unknown> = { ...p };
  const contactId = typeof p.contactId === "string" ? p.contactId : null;
  const itemId = typeof p.itemId === "string" ? p.itemId : typeof p.workItemId === "string" ? p.workItemId : null;
  if (itemId) {
    const [w] = await tx
      .select({ id: s.workItem.id, ref: s.workItem.ref, title: s.workItem.title, stage: s.workItem.stage, status: s.workItem.status, statusReason: s.workItem.statusReason, data: s.workItem.data, contactId: s.workItem.contactId, assigneeUserId: s.workItem.assigneeUserId, source: s.workItem.source, createdByUserId: s.workItem.createdByUserId, createdByName: s.workItem.createdByName, type: s.workItemType.key, createdAt: s.workItem.createdAt })
      .from(s.workItem)
      .innerJoin(s.workItemType, eq(s.workItemType.id, s.workItem.typeId))
      .where(eq(s.workItem.id, itemId));
    if (w) out.card = { ...w, ref: Number(w.ref) };
  }
  if (typeof p.docId === "string") {
    const [d] = await tx
      .select({ id: s.finDoc.id, kind: s.finDoc.kind, number: s.finDoc.number, status: s.finDoc.status, currency: s.finDoc.currency, total: s.finDoc.total, paid: s.finDoc.paidTotal, issueDate: s.finDoc.issueDate, dueDate: s.finDoc.dueDate, validUntil: s.finDoc.validUntil })
      .from(s.finDoc)
      .where(eq(s.finDoc.id, p.docId));
    if (d) out.document = d;
  }
  const cid = contactId ?? ((out.card as { contactId?: string } | undefined)?.contactId ?? null);
  if (cid) {
    const [c] = await tx
      .select({ id: s.contact.id, name: s.contact.name, phone: s.contact.phone, email: s.contact.email, source: s.contact.source, ownerUserId: s.contact.ownerUserId, custom: s.contact.custom, dnd: s.contact.dnd, createdAt: s.contact.createdAt })
      .from(s.contact)
      .where(eq(s.contact.id, cid));
    if (c) out.contact = c;
  }
  return out;
}

export const BACKOFF_MIN = [1, 5, 30, 120, 360, 720];
const MAX_ATTEMPTS = BACKOFF_MIN.length;

export function signature(secret: string, timestamp: number, body: string) {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

type Fetcher = (url: string, init: RequestInit) => Promise<{ status: number }>;
let testFetch: Fetcher | null = null;
export function setWebhookFetchForTests(f: Fetcher | null) {
  testFetch = f;
}

/** One signed POST to a receiver: public https only, 10 s, no redirects. Never throws. Used by company and platform webhooks. */
export async function sendSigned(url: string, secretSealed: string, d: { id: string; event: string; createdAt: Date; payload: unknown }, now = new Date()): Promise<{ code: number | null; error: string | null }> {
  const body = JSON.stringify({ id: d.id, event: d.event, created_at: d.createdAt.toISOString(), data: d.payload });
  const ts = Math.floor(now.getTime() / 1000);
  let code: number | null = null;
  try {
    if (!testFetch) await assertPublicUrl(url);
    const res = await (testFetch ?? fetch)(url, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
      headers: { "Content-Type": "application/json", "User-Agent": "DT-CRM-Webhooks/1", "X-DTCRM-Event": d.event, "X-DTCRM-Delivery": d.id, "X-DTCRM-Signature": `t=${ts},v1=${signature(unseal(secretSealed, PURPOSE), ts, body)}` },
      body,
    });
    code = res.status;
    return { code, error: code < 200 || code >= 300 ? `HTTP ${code}` : null };
  } catch (e) {
    return { code, error: e instanceof Error ? e.message.slice(0, 300) : "error" };
  }
}
/** A new signing secret: shown once, kept sealed. */
export const newWebhookSecret = () => {
  const secret = `whsec_${randomBytes(24).toString("base64url")}`;
  return { secret, sealed: seal(secret, PURPOSE) };
};

/** Worker step: sends due deliveries (10 s timeout, no redirects), retrying with backoff; endpoints that keep failing are switched off. */
export async function deliverWebhooks(companyId: string, db: Db = getDb(), now = new Date()) {
  const due = await withSystem(
    companyId,
    (tx) =>
      tx
        .select({ d: s.webhookDelivery, url: s.webhookEndpoint.url, secret: s.webhookEndpoint.secretSealed, active: s.webhookEndpoint.active })
        .from(s.webhookDelivery)
        .innerJoin(s.webhookEndpoint, eq(s.webhookEndpoint.id, s.webhookDelivery.endpointId))
        .where(and(eq(s.webhookDelivery.status, "pending"), lte(s.webhookDelivery.nextAt, now)))
        .orderBy(asc(s.webhookDelivery.createdAt))
        .limit(50),
    db,
  );
  let sent = 0;
  for (const { d, url, secret, active } of due) {
    if (!active) {
      await withSystem(companyId, (tx) => tx.update(s.webhookDelivery).set({ status: "failed", error: "endpoint switched off" }).where(eq(s.webhookDelivery.id, d.id)), db);
      continue;
    }
    const { code, error } = await sendSigned(url, secret, { id: d.id, event: d.event, createdAt: d.createdAt, payload: d.payload }, now);
    const ok = !error;
    const attempts = d.attempts + 1;
    await withSystem(
      companyId,
      async (tx) => {
        await tx
          .update(s.webhookDelivery)
          .set(ok ? { status: "done", attempts, responseCode: code, error: null, deliveredAt: now } : { status: attempts >= MAX_ATTEMPTS ? "failed" : "pending", attempts, responseCode: code, error, nextAt: new Date(now.getTime() + BACKOFF_MIN[Math.min(attempts - 1, MAX_ATTEMPTS - 1)] * 60e3) })
          .where(eq(s.webhookDelivery.id, d.id));
        await tx
          .update(s.webhookEndpoint)
          .set(ok ? { failures: 0, lastStatus: code, lastAt: now } : { failures: sql`${s.webhookEndpoint.failures} + 1`, lastStatus: code, lastAt: now, active: sql`${s.webhookEndpoint.failures} + 1 < 50` })
          .where(eq(s.webhookEndpoint.id, d.endpointId));
      },
      db,
    );
    if (ok) sent++;
  }
  return sent;
}

/** Deliveries older than 30 days are removed (worker, nightly). */
export async function pruneDeliveries(companyId: string, db: Db = getDb(), now = new Date()) {
  await withSystem(companyId, (tx) => tx.delete(s.webhookDelivery).where(lte(s.webhookDelivery.createdAt, new Date(now.getTime() - 30 * 86_400_000))), db);
}

/* ---------------------------------------------------------------- requests for "soon" integrations */

export async function requestIntegration(actor: Actor, key: string, note?: string) {
  const it = integrationByKey(key);
  if (!it || it.status !== "soon") throw new Error("unknown integration");
  if (actor.kind !== "user") throw new Error("only users ask for integrations");
  await withActor(actor, (tx) =>
    tx
      .insert(s.integrationRequest)
      .values({ key, userId: actor.userId, note: note?.trim().slice(0, 500) || null })
      .onConflictDoUpdate({ target: [s.integrationRequest.companyId, s.integrationRequest.key], set: { note: note?.trim().slice(0, 500) || null, userId: actor.userId, createdAt: new Date() } }),
  );
  // The request is noted on the subscriber's account card in the platform's own CRM, so it reaches a person.
  const { syncTenant } = await import("@/lib/platform/house");
  await syncTenant(actor.companyId, `طلب ربط «${it.nameAr}»${note?.trim() ? `: ${note.trim().slice(0, 200)}` : ""}.`);
}

export async function myIntegrationRequests(actor: Actor) {
  return withActor(actor, async (tx) => (await tx.select({ key: s.integrationRequest.key }).from(s.integrationRequest)).map((r) => r.key));
}

export async function integrationDemand(db: Db = getDb()) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.platform', '1', true)`);
    return (await tx.execute<{ key: string; companies: number; last_at: Date }>(sql`select * from app.integration_demand() order by companies desc`)).rows.map((r) => ({ ...r, companies: Number(r.companies) }));
  });
}

