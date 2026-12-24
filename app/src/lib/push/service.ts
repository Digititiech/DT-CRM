import fs from "node:fs";
import path from "node:path";
import webpush from "web-push";
import { and, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { withActor, withSystem, type Actor, type Db } from "@/db/client";
import * as s from "@/db/schema";

/**
 * Phone push notifications (Web Push). The worker turns new notification rows
 * into pushes for each user's subscribed devices, by the user's preference.
 * VAPID keys come from the environment, or are made once and kept on the
 * files volume (shared by app and worker, included in backups).
 */
export type PushPref = "all" | "important" | "off";
export const PUSH_PREFS: PushPref[] = ["all", "important", "off"];
/** Kinds left out under "important". */
const MINOR = new Set(["stage_changed", "task.done"]);
/** Unsent rows older than this are skipped, never pushed late. */
const STALE_MS = 15 * 60_000;

let cached: { publicKey: string; privateKey: string } | null = null;
export function vapidKeys() {
  if (cached) return cached;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    return (cached = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY });
  }
  const dir = path.join(process.env.FILES_DIR ?? path.join(process.cwd(), ".files"), ".system");
  const file = path.join(dir, "vapid.json");
  try {
    return (cached = JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    fs.mkdirSync(dir, { recursive: true });
    const k = webpush.generateVAPIDKeys();
    try {
      fs.writeFileSync(file, JSON.stringify(k), { mode: 0o600, flag: "wx" });
      return (cached = k);
    } catch {
      return (cached = JSON.parse(fs.readFileSync(file, "utf8"))); // another process wrote it first
    }
  }
}

const userId = (a: Actor) => {
  if (a.kind !== "user") throw new Error("user only");
  return a.userId;
};

export async function subscribePush(actor: Actor, sub: { endpoint: string; keys: { p256dh: string; auth: string } }, device?: string | null) {
  const uid = userId(actor);
  if (!/^https:\/\//.test(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) throw new Error("bad subscription");
  await withActor(actor, async (tx) => {
    await tx.execute(sql`select app.release_push_endpoint(${sub.endpoint})`);
    await tx.insert(s.pushSubscription).values({ userId: uid, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, device: device?.slice(0, 120) ?? null });
  });
}

export async function unsubscribePush(actor: Actor, endpoint: string) {
  await withActor(actor, (tx) => tx.delete(s.pushSubscription).where(eq(s.pushSubscription.endpoint, endpoint)));
}

export async function getPushState(actor: Actor) {
  const uid = userId(actor);
  return withActor(actor, async (tx) => {
    const [p] = await tx.select().from(s.notificationPref).where(eq(s.notificationPref.userId, uid));
    const devices = await tx.select({ endpoint: s.pushSubscription.endpoint, device: s.pushSubscription.device, createdAt: s.pushSubscription.createdAt }).from(s.pushSubscription);
    return { pref: (p?.push ?? "all") as PushPref, devices };
  });
}

export async function setPushPref(actor: Actor, pref: PushPref) {
  const uid = userId(actor);
  if (!PUSH_PREFS.includes(pref)) throw new Error("bad preference");
  await withActor(actor, (tx) =>
    tx.insert(s.notificationPref).values({ userId: uid, push: pref }).onConflictDoUpdate({ target: s.notificationPref.userId, set: { push: pref, updatedAt: new Date() } }),
  );
}

type Sender = (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string) => Promise<void>;
const webSender: Sender = async (sub, payload) => {
  const k = vapidKeys();
  await webpush.sendNotification(sub, payload, { vapidDetails: { subject: process.env.BETTER_AUTH_URL || "mailto:admin@localhost", publicKey: k.publicKey, privateKey: k.privateKey }, TTL: 3600 });
};

/** Worker step: push new notifications of one company. Returns pushes sent. */
export async function deliverPush(companyId: string, db?: Db, opts: { send?: Sender; now?: () => Date } = {}) {
  const send = opts.send ?? webSender;
  const now = (opts.now ?? (() => new Date()))();
  return withSystem(
    companyId,
    async (tx) => {
      await tx.update(s.notification).set({ pushedAt: now }).where(and(isNull(s.notification.pushedAt), lt(s.notification.createdAt, new Date(now.getTime() - STALE_MS))));
      const rows = await tx.select().from(s.notification).where(isNull(s.notification.pushedAt)).orderBy(s.notification.createdAt).limit(200);
      if (!rows.length) return 0;
      const users = [...new Set(rows.map((r) => r.userId))];
      const [subs, prefs] = await Promise.all([
        tx.select().from(s.pushSubscription).where(inArray(s.pushSubscription.userId, users)),
        tx.select().from(s.notificationPref).where(inArray(s.notificationPref.userId, users)),
      ]);
      const pref = new Map(prefs.map((p) => [p.userId, p.push as PushPref]));
      const gone = new Set<string>();
      let sent = 0;
      for (const n of rows) {
        const p = pref.get(n.userId) ?? "all";
        if (p === "off" || (p === "important" && MINOR.has(n.kind))) continue;
        const payload = JSON.stringify({ title: n.title, body: n.body ?? "", link: n.link ?? "/notifications", tag: n.id });
        for (const sub of subs.filter((x) => x.userId === n.userId && !gone.has(x.endpoint))) {
          try {
            await send({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload);
            sent++;
          } catch (e) {
            const code = (e as { statusCode?: number }).statusCode;
            if (code === 404 || code === 410) gone.add(sub.endpoint);
            else console.error("push failed", code ?? e);
          }
        }
      }
      await tx.update(s.notification).set({ pushedAt: now }).where(inArray(s.notification.id, rows.map((r) => r.id)));
      if (gone.size) await tx.delete(s.pushSubscription).where(inArray(s.pushSubscription.endpoint, [...gone]));
      return sent;
    },
    db,
  );
}
