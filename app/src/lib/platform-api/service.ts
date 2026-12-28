/** Keys and event addresses of the platform API. Managed by the platform admin only; keys themselves can never make keys. */
import { randomBytes } from "node:crypto";
import { BlockList, isIP } from "node:net";
import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import * as s from "@/db/schema";
import { sha256 } from "@/lib/crypto/seal";
import { assertPublicUrl, newWebhookSecret } from "@/lib/integrations/service";
import type { PlatformActor } from "@/lib/platform/staff";
import { PLATFORM_EVENTS, PLATFORM_SCOPES, type PlatformScope } from "./reference";

const admin = (by: PlatformActor) => {
  if (by.platformRole !== "admin") throw new Error("forbidden");
};

/** "203.0.113.7" or "203.0.113.0/24" (IPv4 or IPv6). */
export function cleanIps(list: string[]) {
  const out = [...new Set(list.map((x) => x.trim()).filter(Boolean))];
  for (const x of out) {
    const [ip, bits, more] = x.split("/");
    const v = isIP(ip);
    if (!v || more !== undefined || (bits !== undefined && (!/^\d{1,3}$/.test(bits) || Number(bits) < 1 || Number(bits) > (v === 4 ? 32 : 128)))) throw new Error(`not an IP address: ${x}`);
  }
  return out;
}
export function ipAllowed(list: string[], raw: string | null) {
  if (!list.length) return true;
  const ip = raw?.replace(/^::ffff:(?=\d+\.)/i, "") ?? "";
  const v = isIP(ip);
  if (!v) return false;
  const b = new BlockList();
  for (const x of list) {
    const [a, bits] = x.split("/");
    const fam = isIP(a) === 6 ? "ipv6" : "ipv4";
    if (bits) b.addSubnet(a, Number(bits), fam);
    else b.addAddress(a, fam);
  }
  return b.check(ip, v === 6 ? "ipv6" : "ipv4");
}

/** The full key is returned once; only its hash is kept. */
export async function createPlatformKey(by: PlatformActor, v: { name: string; scopes: string[]; allowedIps?: string[]; expiresAt?: Date | null }, db: Db = getDb()) {
  admin(by);
  const scopes = [...new Set(v.scopes.filter((x): x is PlatformScope => (PLATFORM_SCOPES as readonly string[]).includes(x)))];
  if (!v.name.trim()) throw new Error("name required");
  if (!scopes.length) throw new Error("choose at least one permission");
  if (v.expiresAt && v.expiresAt <= new Date()) throw new Error("the end date must be in the future");
  const token = `dtp_${randomBytes(32).toString("base64url")}`;
  await db.insert(s.platformApiKey).values({ name: v.name.trim().slice(0, 80), prefix: token.slice(0, 10), hash: sha256(token), scopes, allowedIps: cleanIps(v.allowedIps ?? []), expiresAt: v.expiresAt ?? null, createdBy: by.id });
  return token;
}
export async function listPlatformKeys(by: PlatformActor, db: Db = getDb()) {
  admin(by);
  return db
    .select({ id: s.platformApiKey.id, name: s.platformApiKey.name, prefix: s.platformApiKey.prefix, scopes: s.platformApiKey.scopes, allowedIps: s.platformApiKey.allowedIps, expiresAt: s.platformApiKey.expiresAt, createdAt: s.platformApiKey.createdAt, lastUsedAt: s.platformApiKey.lastUsedAt, lastIp: s.platformApiKey.lastIp, revokedAt: s.platformApiKey.revokedAt, by: s.user.name })
    .from(s.platformApiKey)
    .leftJoin(s.user, eq(s.user.id, s.platformApiKey.createdBy))
    .orderBy(desc(s.platformApiKey.createdAt));
}
export async function revokePlatformKey(by: PlatformActor, id: string, db: Db = getDb()) {
  admin(by);
  await db.update(s.platformApiKey).set({ revokedAt: new Date() }).where(and(eq(s.platformApiKey.id, id), isNull(s.platformApiKey.revokedAt)));
}

export type PlatformKey = { id: string; name: string; scopes: string[]; allowedIps: string[]; expiresAt: Date | null; by: PlatformActor };

/** A live key whose maker is still an active platform admin; null for anything else. */
export async function authenticatePlatformKey(token: string, db: Db = getDb()): Promise<PlatformKey | null> {
  if (!/^dtp_[\w-]{40,}$/.test(token)) return null;
  const [k] = await db
    .select({ k: s.platformApiKey, role: s.user.platformRole, active: s.user.active })
    .from(s.platformApiKey)
    .innerJoin(s.user, eq(s.user.id, s.platformApiKey.createdBy))
    .where(and(eq(s.platformApiKey.hash, sha256(token)), isNull(s.platformApiKey.revokedAt)));
  if (!k || !k.active || k.role !== "admin" || (k.k.expiresAt && k.k.expiresAt <= new Date())) return null;
  return { id: k.k.id, name: k.k.name, scopes: k.k.scopes, allowedIps: k.k.allowedIps, expiresAt: k.k.expiresAt, by: { id: k.k.createdBy!, platformRole: "admin", platformPermissions: {} } };
}

export async function platformApiLog(by: PlatformActor, db: Db = getDb()) {
  admin(by);
  return db
    .select({ id: s.platformApiLog.id, at: s.platformApiLog.at, key: s.platformApiKey.name, method: s.platformApiLog.method, path: s.platformApiLog.path, status: s.platformApiLog.status, error: s.platformApiLog.error, ip: s.platformApiLog.ip })
    .from(s.platformApiLog)
    .leftJoin(s.platformApiKey, eq(s.platformApiKey.id, s.platformApiLog.keyId))
    .orderBy(desc(s.platformApiLog.id))
    .limit(50);
}

/* ---------------- event addresses ---------------- */

const cleanEvents = (e: string[]) => {
  const out = [...new Set(e.filter((x) => (PLATFORM_EVENTS as readonly { key: string }[]).some((y) => y.key === x)))];
  if (!out.length) throw new Error("choose at least one event");
  return out;
};
export async function createPlatformWebhook(by: PlatformActor, v: { name?: string; url: string; events: string[] }, db: Db = getDb()) {
  admin(by);
  const events = cleanEvents(v.events);
  const url = await assertPublicUrl(v.url.trim());
  const { secret, sealed } = newWebhookSecret();
  const [r] = await db.insert(s.platformWebhook).values({ name: v.name?.trim().slice(0, 80) || new URL(url).hostname, url, events, secretSealed: sealed }).returning({ id: s.platformWebhook.id });
  return { id: r.id, secret };
}
export async function updatePlatformWebhook(by: PlatformActor, id: string, v: { name?: string; url?: string; events?: string[]; active?: boolean }, db: Db = getDb()) {
  admin(by);
  const set: Partial<typeof s.platformWebhook.$inferInsert> = {};
  if (v.url !== undefined) set.url = await assertPublicUrl(v.url.trim());
  if (v.name !== undefined && v.name.trim()) set.name = v.name.trim().slice(0, 80);
  if (v.events !== undefined) set.events = cleanEvents(v.events);
  if (v.active !== undefined) Object.assign(set, { active: v.active, ...(v.active ? { failures: 0 } : {}) });
  if (!Object.keys(set).length) return;
  const r = await db.update(s.platformWebhook).set(set).where(eq(s.platformWebhook.id, id)).returning({ id: s.platformWebhook.id });
  if (!r.length) throw new Error("webhook not found");
}
export async function rotatePlatformSecret(by: PlatformActor, id: string, db: Db = getDb()) {
  admin(by);
  const { secret, sealed } = newWebhookSecret();
  const r = await db.update(s.platformWebhook).set({ secretSealed: sealed }).where(eq(s.platformWebhook.id, id)).returning({ id: s.platformWebhook.id });
  if (!r.length) throw new Error("webhook not found");
  return secret;
}
export async function deletePlatformWebhook(by: PlatformActor, id: string, db: Db = getDb()) {
  admin(by);
  const r = await db.delete(s.platformWebhook).where(eq(s.platformWebhook.id, id)).returning({ id: s.platformWebhook.id });
  if (!r.length) throw new Error("webhook not found");
}
export async function testPlatformWebhook(by: PlatformActor, id: string, db: Db = getDb()) {
  admin(by);
  const [h] = await db.select({ id: s.platformWebhook.id }).from(s.platformWebhook).where(eq(s.platformWebhook.id, id));
  if (!h) throw new Error("webhook not found");
  await db.insert(s.platformWebhookDelivery).values({ webhookId: id, event: "ping", payload: { message: "Test from DT-CRM platform" } });
}
export async function listPlatformWebhooks(by: PlatformActor, db: Db = getDb()) {
  admin(by);
  const hooks = await db.select().from(s.platformWebhook).orderBy(s.platformWebhook.createdAt);
  const out = [];
  for (const { secretSealed: _, ...h } of hooks) {
    const deliveries = await db
      .select({ id: s.platformWebhookDelivery.id, event: s.platformWebhookDelivery.event, status: s.platformWebhookDelivery.status, attempts: s.platformWebhookDelivery.attempts, responseCode: s.platformWebhookDelivery.responseCode, error: s.platformWebhookDelivery.error, createdAt: s.platformWebhookDelivery.createdAt })
      .from(s.platformWebhookDelivery).where(eq(s.platformWebhookDelivery.webhookId, h.id)).orderBy(desc(s.platformWebhookDelivery.createdAt)).limit(10);
    out.push({ ...h, deliveries });
  }
  return out;
}
