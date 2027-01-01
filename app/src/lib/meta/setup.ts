/**
 * Setting up the one Meta app: what to choose at Meta for each module, whether our address answers Meta's check,
 * what happened each time somebody asked, and what Meta says it sends us. Platform admin only. The verify token and the
 * app secret are never returned, logged or stored from here.
 */
import { randomInt, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import { readPlatform, writePlatform } from "@/lib/platform/kv";
import { META_MODULES, metaAppStatus, type MetaModule } from "./app";
import { appCall, MetaError } from "./graph";
import { NEEDS } from "./links";

const uniq = (x: string[]) => [...new Set(x)];
const both = (m: "messages" | "comments") => [...NEEDS.page[m].scopes, ...NEEDS.instagram[m].scopes];
/** Permissions Meta requires beside the ones we use (developers.facebook.com/docs/permissions). */
const BESIDE = ["pages_show_list", "pages_read_engagement"];

/** What each login configuration must ask for. One module's permissions only (spec §2); comments answer privately, so they include messages. */
export const CONFIG_NEEDS: Record<MetaModule, { scopes: string[]; assets: string[]; variation: string }> = {
  messages: { scopes: uniq([...BESIDE, ...both("messages")]), assets: ["Pages", "Instagram accounts"], variation: "General" },
  comments: { scopes: uniq([...BESIDE, ...both("messages"), ...both("comments")]), assets: ["Pages", "Instagram accounts"], variation: "General" },
  whatsapp: { scopes: ["whatsapp_business_management", "whatsapp_business_messaging"], assets: ["WhatsApp accounts"], variation: "WhatsApp Embedded Signup" },
};

export const META_OBJECTS = ["page", "instagram", "whatsapp_business_account"] as const;
export type MetaObjectKey = (typeof META_OBJECTS)[number];
/** The fields to tick in the app's webhook page, per product. */
export const WEBHOOK_FIELDS: Record<MetaObjectKey, string[]> = {
  page: uniq([...NEEDS.page.messages.fields, ...NEEDS.page.comments.fields]),
  instagram: uniq([...NEEDS.instagram.messages.fields, ...NEEDS.instagram.comments.fields]),
  whatsapp_business_account: ["messages", "account_update", "message_template_status_update", "phone_number_quality_update"],
};

/* ---------------------------------------------------------------- Meta's check of our address */

export type CheckResult = "ok" | "wrong_token" | "no_token" | "no_mode" | "not_saved";
export type Attempt = { at: string; result: CheckResult; /** The caller names itself as Meta. */ meta: boolean; /** How long the token sent was; ours is 48. */ length: number };
const KEY = "meta_webhook_checks";
const SELF = "DT-CRM-self-test";
let lastWrite = 0;

/** Answers hub.challenge as plain text when the token is ours. Spaces around a pasted token do not count. */
export async function answerCheck(req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const ours = (await metaAppStatus())?.verifyToken ?? "";
  const sent = (q.get("hub.verify_token") ?? "").trim();
  const a = Buffer.from(ours), b = Buffer.from(sent);
  const result: CheckResult = q.get("hub.mode") !== "subscribe" ? "no_mode" : !ours ? "not_saved" : !sent ? "no_token" : a.length === b.length && timingSafeEqual(a, b) ? "ok" : "wrong_token";
  const agent = req.headers.get("user-agent") ?? "";
  if (agent !== SELF && result !== "no_mode") await remember({ at: new Date().toISOString(), result, meta: /facebook|meta/i.test(agent), length: Math.min(sent.length, 999) }).catch(() => undefined);
  const headers = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" };
  return result === "ok" ? new Response(q.get("hub.challenge") ?? "", { headers }) : new Response("forbidden", { status: 403, headers });
}

/** The last ten; strangers knocking are written at most once in five seconds. */
async function remember(x: Attempt) {
  if (x.result !== "ok" && !x.meta && Date.now() - lastWrite < 5000) return;
  lastWrite = Date.now();
  await writePlatform(KEY, [x, ...((await readPlatform<Attempt[]>(KEY)) ?? [])].slice(0, 10));
}

/* ---------------------------------------------------------------- the self test */

export type SelfTest = { ok: boolean; /** Right token: 200, plain text, the challenge itself, no redirect. */ right: boolean; /** Wrong token: refused, challenge not shown. */ wrong: boolean; reached: boolean };
/** Asks our own public address the way Meta does, once with the right token and once with a wrong one. */
export async function selfTest(address: string, http: typeof fetch = fetch): Promise<SelfTest> {
  const token = (await metaAppStatus())?.verifyToken;
  if (!token) return { ok: false, right: false, wrong: false, reached: false };
  const ask = async (t: string) => {
    const challenge = String(randomInt(1e9, 2e9));
    const u = new URL(address);
    for (const [k, v] of Object.entries({ "hub.mode": "subscribe", "hub.challenge": challenge, "hub.verify_token": t })) u.searchParams.set(k, v);
    const r = await http(u, { redirect: "manual", headers: { "User-Agent": SELF }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
    return { status: r.status, same: (await r.text()) === challenge, plain: (r.headers.get("content-type") ?? "").startsWith("text/plain") };
  };
  try {
    const [good, bad] = [await ask(token), await ask(`${"0".repeat(token.length - 1)}x`)];
    const right = good.status === 200 && good.same && good.plain, wrong = bad.status === 403 && !bad.same;
    return { ok: right && wrong, right, wrong, reached: true };
  } catch {
    return { ok: false, right: false, wrong: false, reached: false };
  }
}

/* ---------------------------------------------------------------- what Meta sends us */

export type ChannelState = { object: MetaObjectKey; /** null = Meta was not asked or did not say. */ active: boolean | null; ourAddress: boolean | null; missing: string[]; lastEvent: string | null };
/** Meta's own list of this app's subscriptions beside the last signed event we stored from each product. */
export async function channelStates(address: string, db: Db = getDb()): Promise<{ channels: ChannelState[]; error: string | null }> {
  type Sub = { object?: string; callback_url?: string; active?: boolean; fields?: (string | { name?: string })[] };
  let subs: Sub[] | null = null, error: string | null = null;
  try {
    const d = (await appCall("GET", "subscriptions")).data;
    subs = Array.isArray(d) ? (d as Sub[]) : [];
  } catch (e) {
    error = e instanceof MetaError ? `${e.kind}:${e.code}` : "other";
  }
  const seen = new Map((await db.execute<{ object: string; at: string }>(sql`SELECT object, max(received_at)::text AS at FROM meta_event GROUP BY object`)).rows.map((r) => [r.object, new Date(r.at).toISOString()]));
  return {
    error,
    channels: META_OBJECTS.map((object) => {
      const mine = subs?.find((x) => x.object === object);
      const fields = (mine?.fields ?? []).map((f) => (typeof f === "string" ? f : (f.name ?? "")));
      return { object, active: subs ? !!mine?.active : null, ourAddress: mine ? mine.callback_url === address : null, missing: mine ? WEBHOOK_FIELDS[object].filter((f) => !fields.includes(f)) : [], lastEvent: seen.get(object) ?? null };
    }),
  };
}

/** Registers Messenger's webhook from here, token included, so nothing is copied by hand. Meta allows this for pages only: Instagram and WhatsApp are set in its dashboard. */
export async function registerPageWebhook(address: string) {
  const token = (await metaAppStatus())?.verifyToken;
  if (!token) throw new Error("meta_not_set_up");
  await appCall("POST", "subscriptions", { object: "page", callback_url: address, verify_token: token, include_values: "true", fields: WEBHOOK_FIELDS.page.join(",") });
}

export const webhookAddress = () => `${(process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "")}/api/meta/webhook`;
export const lastChecks = async () => (await readPlatform<Attempt[]>(KEY)) ?? [];
export const modulesMissingConfig = (configs: Partial<Record<MetaModule, string>>) => META_MODULES.filter((m) => !configs[m]);
