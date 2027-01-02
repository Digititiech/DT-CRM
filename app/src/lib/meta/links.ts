/**
 * A company's links to its Meta assets: the official sign-in, choosing assets, switching modules, testing, unlinking.
 * Company admins only; the tokens stay sealed in the database and are never returned from here.
 */
import { and, desc, eq, isNotNull, ne, or } from "drizzle-orm";
import { withActor, type Actor, type Db, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { seal, unseal } from "@/lib/crypto/seal";
import { metaAppStatus, moduleAccess, type MetaModule } from "./app";
import { BESIDE, codeOf, discover, emptyAttempt, type AssetKind, type Attempt, type Available, type Outcome } from "./discover";
import { exchangeCode, graph, inspectToken, longLived, MetaError } from "./graph";

const PURPOSE = "meta-token";
export type { AssetKind, Attempt, Available, Outcome };
export type SocialModule = Exclude<MetaModule, "whatsapp">;
export const SOCIAL_MODULES: SocialModule[] = ["messages", "comments"];

/** The permissions a module needs on each kind of asset, and the events it listens to. */
export const NEEDS: Record<AssetKind, Record<SocialModule, { scopes: string[]; fields: string[] }>> = {
  page: {
    messages: { scopes: ["pages_messaging", "pages_manage_metadata"], fields: ["messages", "messaging_postbacks", "message_deliveries", "message_reads", "message_reactions", "message_echoes", "messaging_referrals"] },
    comments: { scopes: ["pages_read_engagement", "pages_read_user_content", "pages_manage_engagement", "pages_manage_metadata"], fields: ["feed", "mention"] },
  },
  instagram: {
    messages: { scopes: ["instagram_basic", "instagram_manage_messages", "pages_manage_metadata"], fields: ["messages", "messaging_postbacks", "messaging_seen", "message_reactions", "messaging_referral"] },
    comments: { scopes: ["instagram_basic", "instagram_manage_comments", "pages_manage_metadata"], fields: ["comments", "mentions"] },
  },
};
export const missingScopes = (kind: AssetKind, m: SocialModule, have: string[]) => NEEDS[kind][m].scopes.filter((x) => !have.includes(x));

const admin = (a: Actor): a is Extract<Actor, { kind: "user" }> => a.kind === "user" && a.role === "admin";
function must(a: Actor) {
  if (!admin(a)) throw new Error("forbidden");
  return a;
}
const log = (tx: Tx, a: Actor, id: string, action: string, data: Record<string, unknown> = {}) =>
  tx.insert(s.auditLog).values({ actorUserId: a.kind === "user" ? a.userId : null, entity: "meta", entityId: id, action: `meta.${action}`, data });
/** Meta's code only; never its words. */
const reason = (e: unknown) => (e instanceof MetaError ? `${e.kind}:${e.code}` : "other");

/* ---------------------------------------------------------------- the official sign-in */

const needed = (m: string | null) => {
  const on: SocialModule[] = m === "comments" ? ["messages", "comments"] : ["messages"];
  return [...new Set([...BESIDE, ...on.flatMap((x) => [...NEEDS.page[x].scopes, ...NEEDS.instagram[x].scopes])])];
};
const STOPPED: Record<MetaError["kind"], Outcome> = { token: "token", permission: "refused", refused: "refused", rate: "temporary", temporary: "temporary" };

/** Every sign-in leaves one line in the audit log: what came, what did not, and why. No tokens (lib/meta/discover.ts). */
export async function recordAttempt(actor: Actor, at: Attempt, db?: Db) {
  await withActor(actor, (tx) => log(tx, actor, "sign_in", "sign_in_checked", at), db);
}
export async function listAttempts(actor: Actor, limit = 5, db?: Db) {
  must(actor);
  const rows = await withActor(actor, (tx) => tx.select({ id: s.auditLog.id, at: s.auditLog.at, data: s.auditLog.data }).from(s.auditLog).where(and(eq(s.auditLog.entity, "meta"), eq(s.auditLog.action, "meta.sign_in_checked"))).orderBy(desc(s.auditLog.id)).limit(limit), db);
  return rows.map((r) => ({ id: String(r.id), at: r.at.toISOString(), ...(r.data as Attempt) }));
}

/** After the official sign-in: keeps the sealed token and what was shared. Signing in again renews every link made with it. */
export async function finishSignIn(actor: Actor, code: string, redirectUri: string, module: string | null = null, db?: Db) {
  must(actor);
  const at = emptyAttempt(module);
  try {
    return await takeIn(actor, code, redirectUri, at, db);
  } catch (e) {
    if (e instanceof MetaError) {
      if (at.outcome === "other") at.outcome = STOPPED[e.kind];
      if (!at.failed.some((x) => x.code.trace === e.trace && x.code.code === e.code)) at.failed.push({ step: "sign_in", code: codeOf(e) });
    }
    await recordAttempt(actor, at, db).catch(() => undefined);
    throw e;
  }
}

async function takeIn(actor: Actor, code: string, redirectUri: string, at: Attempt, db?: Db) {
  const a = must(actor);
  let token: string;
  try {
    token = await exchangeCode(code, redirectUri);
  } catch (e) {
    if (e instanceof MetaError && e.kind !== "temporary" && e.kind !== "rate") at.outcome = "code";
    throw e;
  }
  let info = await inspectToken(token);
  if (!info.userId) throw new MetaError(190, "token");
  if (info.type === "USER") {
    const t = await longLived(token).catch(() => token);
    if (t !== token) [token, info] = [t, await inspectToken(t)];
  }
  const available = await discover(token, info, needed(at.module), at);
  // Links that had stopped work again, as far as their asset is still shared: each with its page's own new token.
  const mine = await withActor(actor, (tx) => tx.select({ id: s.metaAsset.id, kind: s.metaAsset.kind, externalId: s.metaAsset.externalId }).from(s.metaAsset).where(ne(s.metaAsset.status, "unlinked")), db);
  const renewed: { id: string; x: Available; token: string }[] = [];
  for (const m of mine) {
    const x = available.find((y) => y.kind === m.kind && y.id === m.externalId);
    if (!x) continue;
    try {
      renewed.push({ id: m.id, x, token: await pageToken(pageIdOf(x), token) });
    } catch (e) {
      if (!(e instanceof MetaError)) throw e;
      at.failed.push({ step: `renew ${x.kind} ${x.id}`, code: codeOf(e) });
    }
  }
  const values = { tokenSealed: seal(token, PURPOSE), scopes: info.scopes, expiresAt: info.expiresAt, status: "connected" as const, lastError: null, available, connectedBy: a.userId };
  return withActor(actor, async (tx) => {
    const [c] = await tx.insert(s.metaConnection).values({ family: "social", metaUserId: info.userId, ...values }).onConflictDoUpdate({ target: [s.metaConnection.companyId, s.metaConnection.family, s.metaConnection.metaUserId], set: values }).returning({ id: s.metaConnection.id });
    for (const { id, x, token: t } of renewed) {
      const [back] = await tx.update(s.metaAsset).set({ status: "connected", lastError: null, tokenSealed: seal(t, PURPOSE), connectionId: c.id, name: x.name, pictureUrl: x.picture, parentExternalId: x.pageId ?? null }).where(eq(s.metaAsset.id, id)).returning({ numberId: s.metaAsset.numberId });
      if (back?.numberId) await tx.update(s.whatsappNumber).set({ status: "connected", lastStatusAt: new Date() }).where(eq(s.whatsappNumber.id, back.numberId));
    }
    await log(tx, actor, c.id, "signed_in", { assets: available.length, scopes: info.scopes });
    await log(tx, actor, "sign_in", "sign_in_checked", at);
    return { id: c.id, assets: available.length };
  }, db);
}

const channelType = { page: "messenger", instagram: "instagram" } as const;

const pageIdOf = (x: { kind: AssetKind; id: string; pageId?: string | null }) => {
  const id = x.kind === "page" ? x.id : x.pageId;
  if (!id) throw new Error("not_shared"); // an Instagram account from before its page was kept: signing in again fills it
  return id;
};
/** The page's own token. Instagram too is read and answered with its page's token (this kind of sign-in has no other). */
async function pageToken(pageId: string, token: string) {
  const t = (await graph("GET", `/${pageId}`, token, { fields: "access_token" })).access_token;
  if (typeof t !== "string" || !t) throw new MetaError(200, "permission");
  return t;
}
/** What the page must send us for one asset. An account's own events follow the app's Instagram webhook once its page is subscribed. */
const pageFields = (kind: AssetKind, modules: SocialModule[]) => (kind === "page" ? modules.flatMap((m) => NEEDS.page[m].fields) : modules.map((m) => (m === "messages" ? "messages" : "feed")));
/** One list per page at Meta, and each call replaces it: so it always carries what the page and its account need together. */
async function listen(tx: Tx, pageId: string, token: string, self: { id: string; kind: AssetKind; modules: SocialModule[] }) {
  const near = await tx.select({ id: s.metaAsset.id, kind: s.metaAsset.kind, modules: s.metaAsset.modules }).from(s.metaAsset).where(and(ne(s.metaAsset.status, "unlinked"), ne(s.metaAsset.id, self.id), or(and(eq(s.metaAsset.kind, "page"), eq(s.metaAsset.externalId, pageId)), and(eq(s.metaAsset.kind, "instagram"), eq(s.metaAsset.parentExternalId, pageId)))));
  const fields = [...new Set([...pageFields(self.kind, self.modules), ...near.flatMap((n) => pageFields(n.kind as AssetKind, SOCIAL_MODULES.filter((m) => n.modules[m])))])];
  if (fields.length) await graph("POST", `/${pageId}/subscribed_apps`, token, { subscribed_fields: fields.join(",") });
  else await graph("DELETE", `/${pageId}/subscribed_apps`, token);
}

async function checkModules(companyId: string, kind: AssetKind, scopes: string[], modules: SocialModule[]) {
  const app = await metaAppStatus();
  for (const m of modules) {
    if (moduleAccess(app, m, companyId) !== "ready") throw new Error("waiting_approval");
    if (missingScopes(kind, m, scopes).length) throw new Error("permission_missing");
  }
}

/** Links one shared asset with the chosen modules. Refused when another company has it. */
export async function linkAsset(actor: Actor, connectionId: string, kind: AssetKind, externalId: string, modules: SocialModule[], db?: Db) {
  const a = must(actor);
  const on = SOCIAL_MODULES.filter((m) => modules.includes(m));
  if (!on.length) throw new Error("choose_module");
  const conn = await withActor(actor, async (tx) => (await tx.select().from(s.metaConnection).where(and(eq(s.metaConnection.id, connectionId), eq(s.metaConnection.status, "connected"))))[0], db);
  // Only what Meta said was shared, never an id that arrives from a page.
  const pick = conn?.available.find((x) => x.kind === kind && x.id === externalId);
  if (!conn?.tokenSealed || !pick) throw new Error("not_shared");
  await checkModules(a.companyId, kind, conn.scopes, on);
  const pageId = pageIdOf(pick);
  const token = await pageToken(pageId, unseal(conn.tokenSealed, PURPOSE));
  const id = await withActor(actor, async (tx) => {
    // The same asset linked here before keeps its channel, so its history and its new messages stay together.
    const [old] = await tx.select({ numberId: s.metaAsset.numberId }).from(s.metaAsset).where(and(eq(s.metaAsset.kind, kind), eq(s.metaAsset.externalId, externalId), isNotNull(s.metaAsset.numberId))).orderBy(desc(s.metaAsset.linkedAt)).limit(1);
    let numberId = old?.numberId ?? null;
    if (numberId) await tx.update(s.whatsappNumber).set({ status: "connected", label: pick.name, lastStatusAt: new Date() }).where(eq(s.whatsappNumber.id, numberId));
    else numberId = (await tx.insert(s.whatsappNumber).values({ label: pick.name, type: channelType[kind], status: "connected", lastStatusAt: new Date() }).returning({ id: s.whatsappNumber.id }))[0].id;
    const [row] = await tx
      .insert(s.metaAsset)
      .values({ connectionId, kind, externalId, parentExternalId: pick.pageId ?? null, name: pick.name, pictureUrl: pick.picture, tokenSealed: seal(token, PURPOSE), numberId, modules: Object.fromEntries(on.map((m) => [m, true])) })
      .returning({ id: s.metaAsset.id })
      .catch((e: unknown) => {
        if ([e, (e as { cause?: unknown })?.cause].some((x) => (x as { constraint?: string } | undefined)?.constraint === "meta_asset_one_company_uq")) throw new Error("taken");
        throw e;
      });
    await log(tx, actor, row.id, "linked", { kind, name: pick.name, modules: on });
    // Last, inside the transaction: if Meta refuses, nothing here says it is linked.
    await listen(tx, pageId, token, { id: row.id, kind, modules: on });
    return row.id;
  }, db);
  return id;
}

async function linked(actor: Actor, id: string, db?: Db) {
  must(actor);
  const row = await withActor(actor, async (tx) => (await tx.select({ a: s.metaAsset, scopes: s.metaConnection.scopes }).from(s.metaAsset).innerJoin(s.metaConnection, eq(s.metaConnection.id, s.metaAsset.connectionId)).where(and(eq(s.metaAsset.id, id), ne(s.metaAsset.status, "unlinked"))))[0], db);
  if (!row?.a.tokenSealed || row.a.kind === "whatsapp") throw new Error("not found");
  return { ...row.a, kind: row.a.kind, token: unseal(row.a.tokenSealed, PURPOSE), scopes: row.scopes };
}

export async function setModules(actor: Actor, id: string, modules: SocialModule[], db?: Db) {
  const x = await linked(actor, id, db);
  const on = SOCIAL_MODULES.filter((m) => modules.includes(m)), was = SOCIAL_MODULES.filter((m) => x.modules[m]);
  // Switching off always works; only what is being switched on has to be allowed.
  await checkModules(x.companyId, x.kind, x.scopes, on.filter((m) => !was.includes(m)));
  await withActor(actor, async (tx) => {
    await tx.update(s.metaAsset).set({ modules: Object.fromEntries(on.map((m) => [m, true])) }).where(eq(s.metaAsset.id, id));
    await log(tx, actor, id, "modules", { before: was, after: on });
    await listen(tx, pageIdOf({ ...x, id: x.externalId, pageId: x.parentExternalId }), x.token, { id, kind: x.kind, modules: on });
  }, db);
}

export type TestResult = { ok: boolean; token: boolean; permissions: string[]; listening: boolean };
/** The "test" button: is the token alive, are the permissions there, does Meta send us its events? Records what it found. */
export async function testAsset(actor: Actor, id: string, db?: Db): Promise<TestResult> {
  const x = await linked(actor, id, db);
  const on = SOCIAL_MODULES.filter((m) => x.modules[m]);
  const r: TestResult = { ok: false, token: false, permissions: [], listening: false };
  let error: string | null = null;
  try {
    const info = await inspectToken(x.token);
    r.token = true;
    r.permissions = [...new Set(on.flatMap((m) => missingScopes(x.kind, m, info.scopes)))];
    const subs = (await graph("GET", `/${pageIdOf({ ...x, id: x.externalId, pageId: x.parentExternalId })}/subscribed_apps`, x.token)).data;
    const appId = (await metaAppStatus())?.appId;
    const mine = Array.isArray(subs) ? (subs as { id?: unknown; subscribed_fields?: unknown[] }[]).find((y) => String(y.id) === appId) : undefined;
    const fields = (mine?.subscribed_fields ?? []).map((f) => (typeof f === "string" ? f : String((f as { name?: string })?.name ?? "")));
    r.listening = !!mine && pageFields(x.kind, on).every((f) => fields.includes(f));
  } catch (e) {
    error = reason(e);
    // Meta being slow for a moment is not a broken link.
    if (e instanceof MetaError && (e.kind === "temporary" || e.kind === "rate")) throw new Error("try_later");
  }
  r.ok = r.token && !r.permissions.length && r.listening;
  await withActor(actor, async (tx) => {
    const dead = !r.token || r.permissions.length > 0;
    await tx.update(s.metaAsset).set({ status: dead ? "broken" : "connected", lastError: error ?? (r.permissions.length ? "permission" : r.listening ? null : "not_listening") }).where(eq(s.metaAsset.id, id));
    if (x.numberId) await tx.update(s.whatsappNumber).set({ status: dead ? "disconnected" : "connected", lastStatusAt: new Date() }).where(eq(s.whatsappNumber.id, x.numberId));
    await log(tx, actor, id, "tested", { ok: r.ok, error });
  }, db);
  return r;
}

/** Stops receiving and sending at once and wipes the token. The chats stay, marked as not linked. */
export async function unlinkAsset(actor: Actor, id: string, db?: Db) {
  const x = await linked(actor, id, db);
  await withActor(actor, async (tx) => {
    await tx.update(s.metaAsset).set({ status: "unlinked", tokenSealed: null, unlinkedAt: new Date(), modules: {} }).where(eq(s.metaAsset.id, id));
    if (x.numberId) await tx.update(s.whatsappNumber).set({ status: "disconnected", lastStatusAt: new Date() }).where(eq(s.whatsappNumber.id, x.numberId));
    const rest = await tx.select({ id: s.metaAsset.id }).from(s.metaAsset).where(and(eq(s.metaAsset.connectionId, x.connectionId), ne(s.metaAsset.status, "unlinked"))).limit(1);
    // The last one gone: nothing needs the sign-in any more, so its token goes too.
    if (!rest.length) await tx.update(s.metaConnection).set({ status: "removed", tokenSealed: null, available: [] }).where(eq(s.metaConnection.id, x.connectionId));
    await log(tx, actor, id, "unlinked", { kind: x.kind, name: x.name });
  }, db);
  // Told to Meta last and on a best effort: here it has already stopped, whatever Meta answers.
  // What the same page still needs for its other link stays.
  await withActor(actor, (tx) => listen(tx, pageIdOf({ ...x, id: x.externalId, pageId: x.parentExternalId }), x.token, { id, kind: x.kind, modules: [] }), db).catch(() => null);
}

/** What the page shows. No tokens. */
export async function listLinks(actor: Actor, db?: Db) {
  must(actor);
  return withActor(actor, async (tx) => {
    const connections = await tx.select({ id: s.metaConnection.id, scopes: s.metaConnection.scopes, status: s.metaConnection.status, expiresAt: s.metaConnection.expiresAt, available: s.metaConnection.available }).from(s.metaConnection).where(and(eq(s.metaConnection.family, "social"), ne(s.metaConnection.status, "removed"))).orderBy(desc(s.metaConnection.createdAt));
    const assets = await tx.select({ id: s.metaAsset.id, connectionId: s.metaAsset.connectionId, kind: s.metaAsset.kind, externalId: s.metaAsset.externalId, name: s.metaAsset.name, picture: s.metaAsset.pictureUrl, modules: s.metaAsset.modules, status: s.metaAsset.status, lastError: s.metaAsset.lastError, linkedAt: s.metaAsset.linkedAt }).from(s.metaAsset).where(ne(s.metaAsset.status, "unlinked")).orderBy(s.metaAsset.linkedAt);
    return { connections, assets };
  }, db);
}
