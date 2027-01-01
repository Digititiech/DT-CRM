import { companyDial } from "@/lib/settings/company";
import { contactByPhone } from "@/lib/contacts/lookup";
import { NextResponse } from "next/server";
import { DrizzleQueryError, and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { withSystem, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { emit } from "@/lib/automation/emit";
import { normalizePhone } from "@/lib/phone/countries";
import { authenticateApiKey } from "./service";
import type { ApiScope } from "./catalog";
import { featuresOf } from "@/lib/platform/rollout";
import { companyHas } from "@/lib/permissions/features";

/**
 * Public REST API v1. Every call carries `Authorization: Bearer dtk_…`; the key decides the
 * company and what it may do. Writes go through the same events as the app, so automations
 * and webhooks fire. Simple per-key limit: 120 requests a minute.
 */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const hits = new Map<string, { n: number; at: number }>();
function rateLimit(keyId: string) {
  const now = Date.now();
  const h = hits.get(keyId);
  if (!h || now - h.at > 60_000) hits.set(keyId, { n: 1, at: now });
  else if (++h.n > 120) throw new ApiError(429, "rate_limited", "too many requests: at most 120 a minute per key");
}

const FEATURE_OF: Record<string, string> = {
  contacts: "contacts", fields: "contacts", tags: "tags", workflows: "work", cards: "work", notes: "work", tasks: "tasks",
  conversations: "inbox", messages: "inbox", templates: "templates", numbers: "inbox", campaigns: "campaigns",
  users: "users", forms: "forms", submissions: "forms", reports: "reports", finance: "finance", automations: "flows_api",
};

export type ApiCtx = { companyId: string; keyId: string; scopes: ApiScope[]; tx: Tx };

export function api(scope: ApiScope | null, fn: (c: ApiCtx, req: Request, params: Record<string, string>) => Promise<unknown>) {
  return async (req: Request, ctx: { params: Promise<Record<string, string>> }) => {
    try {
      const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
      const key = await authenticateApiKey(token);
      if (!key) throw new ApiError(401, "unauthorized", "missing or invalid API key");
      if (scope && !key.scopes.includes(scope)) throw new ApiError(403, "forbidden", `this key lacks the ${scope} permission`);
      rateLimit(key.keyId);
      const params = await ctx.params;
      const data = await withSystem(key.companyId, async (tx) => {
        // A key can't reach a feature the company's plan doesn't include.
        const feature = scope ? FEATURE_OF[scope.split(":")[0]] : undefined;
        if (feature) {
          if (!companyHas(await featuresOf(tx, key.companyId), feature)) throw new ApiError(403, "not_in_plan", `the company's plan does not include ${feature}`);
        }
        return fn({ ...key, tx }, req, params);
      });
      return NextResponse.json({ data }, { status: req.method === "POST" ? 201 : 200 });
    } catch (e) {
      if (e instanceof ApiError) return NextResponse.json({ error: { code: e.code, message: e.message } }, { status: e.status });
      const m = e instanceof Error ? e.message : "error";
      // A database error carries the query and its values: for our log, not for the caller.
      if (e instanceof Error && (e instanceof DrizzleQueryError || m.startsWith("Failed query") || "severity" in e)) {
        console.error("api call failed", req.method, new URL(req.url).pathname, e);
        return NextResponse.json({ error: { code: "server_error", message: "something went wrong on our side; try again" } }, { status: 500 });
      }
      return NextResponse.json({ error: { code: "bad_request", message: m } }, { status: 400 });
    }
  };
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  try {
    const b = await req.json();
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new Error();
    return b as Record<string, unknown>;
  } catch {
    throw new ApiError(400, "invalid_json", "the body must be a JSON object");
  }
}

/** For calls whose body may be left out. */
export async function optionalBody(req: Request): Promise<Record<string, unknown>> {
  const raw = await req.clone().text();
  return raw.trim() ? body(req) : {};
}

const str = (v: unknown, max = 500) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

export const contactOut = (c: typeof s.contact.$inferSelect) => ({
  id: c.id,
  name: c.name,
  phone: c.phone.startsWith("tenant-") ? null : c.phone,
  email: c.email,
  source: c.source,
  owner_user_id: c.ownerUserId,
  custom: c.custom,
  do_not_disturb: c.dnd,
  created_at: c.createdAt,
  last_activity_at: c.lastActivityAt,
});

export async function findContact(tx: Tx, b: Record<string, unknown>) {
  const id = str(b.contact_id, 60);
  if (id) {
    const [c] = await tx.select().from(s.contact).where(eq(s.contact.id, id));
    if (!c) throw new ApiError(404, "not_found", "customer not found");
    return c;
  }
  const phone = str(b.phone, 30);
  const digits = phone ? normalizePhone(phone, await companyDial(tx))?.digits : undefined;
  if (!digits) throw new ApiError(422, "invalid", "give contact_id or a valid phone in international format");
  const c = (await contactByPhone(tx, digits))?.contact;
  if (!c) throw new ApiError(404, "not_found", "no customer with this phone");
  return c;
}

/** Creates a customer, or updates the one with the same phone (name, email, source, custom fields, tags). */
export async function upsertContact(tx: Tx, b: Record<string, unknown>) {
  const digits = normalizePhone(str(b.phone, 30) ?? "", await companyDial(tx))?.digits;
  if (!digits) throw new ApiError(422, "invalid", "phone is required, in international format (e.g. +971501234567)");
  const custom = b.custom && typeof b.custom === "object" && !Array.isArray(b.custom) ? (b.custom as Record<string, unknown>) : {};
  const found = (await contactByPhone(tx, digits))?.contact;
  let c = found!;
  let created = false;
  if (found) {
    [c] = await tx
      .update(s.contact)
      .set({ name: str(b.name, 120) ?? found.name, email: str(b.email, 200) ?? found.email, source: found.source ?? str(b.source, 80), custom: { ...(found.custom as object), ...custom }, updatedAt: new Date() })
      .where(eq(s.contact.id, found.id))
      .returning();
  } else {
    [c] = await tx.insert(s.contact).values({ phone: digits, name: str(b.name, 120), email: str(b.email, 200), source: str(b.source, 80) ?? "api", custom }).returning();
    created = true;
    await emit(tx, "contact.created", { contactId: c.id, source: "api" });
  }
  if (Array.isArray(b.tags))
    for (const name of b.tags.filter((t): t is string => typeof t === "string" && !!t.trim()).slice(0, 20)) {
      await tx.insert(s.tag).values({ name: name.trim().slice(0, 40) }).onConflictDoNothing();
      const [t] = await tx.select({ id: s.tag.id }).from(s.tag).where(eq(s.tag.name, name.trim().slice(0, 40)));
      if (t) await tx.insert(s.contactTag).values({ contactId: c.id, tagId: t.id }).onConflictDoNothing();
    }
  return { contact: contactOut(c), created };
}

export async function listContacts(tx: Tx, u: URL) {
  const limit = Math.min(100, Math.max(1, Number(u.searchParams.get("limit")) || 25));
  const offset = Math.max(0, Number(u.searchParams.get("offset")) || 0);
  const phone = u.searchParams.get("phone");
  const q = u.searchParams.get("q")?.trim();
  const tag = u.searchParams.get("tag")?.trim();
  const owner = u.searchParams.get("owner_user_id")?.trim();
  const where = and(
    eq(s.contact.isGroup, false),
    phone ? eq(s.contact.phone, normalizePhone(phone, await companyDial(tx))?.digits ?? "-") : q ? or(ilike(s.contact.name, `%${q}%`), ilike(s.contact.email, `%${q}%`), ilike(s.contact.phone, `%${q.replace(/\D/g, "") || q}%`)) : undefined,
    tag ? sql`${s.contact.id} IN (SELECT ct.contact_id FROM contact_tag ct JOIN tag t ON t.id = ct.tag_id WHERE t.name = ${tag})` : undefined,
    owner ? eq(s.contact.ownerUserId, owner) : undefined,
  );
  const rows = await tx.select().from(s.contact).where(where).orderBy(desc(s.contact.createdAt)).limit(limit).offset(offset);
  return { items: rows.map(contactOut), limit, offset };
}

export const cardOut = (w: typeof s.workItem.$inferSelect, type: string) => ({
  ref: w.ref,
  id: w.id,
  type,
  title: w.title,
  stage: w.stage,
  status: w.status,
  status_reason: w.statusReason,
  contact_id: w.contactId,
  assignee_user_id: w.assigneeUserId,
  data: w.data,
  source: w.source,
  created_by_user_id: w.createdByUserId,
  created_by: w.createdByName,
  created_at: w.createdAt,
  closed_at: w.closedAt,
});

export async function createCard(tx: Tx, b: Record<string, unknown>) {
  const typeKey = str(b.type, 60);
  if (!typeKey) throw new ApiError(422, "invalid", "type is required (the workflow's key)");
  const [type] = await tx.select().from(s.workItemType).where(eq(s.workItemType.key, typeKey));
  if (!type) throw new ApiError(404, "not_found", `no workflow with key ${typeKey}`);
  const contact = b.contact_id || b.phone ? await findContact(tx, b).catch(async (e) => (e instanceof ApiError && e.status === 404 && b.phone ? (await upsertContact(tx, b)).contact : Promise.reject(e))) : null;
  if (!contact) throw new ApiError(422, "invalid", "give contact_id or phone");
  const stages = type.stages as { key: string }[];
  const stage = str(b.stage, 60) ?? stages[0]?.key;
  if (!stages.some((x) => x.key === stage)) throw new ApiError(422, "invalid", `unknown stage; use one of: ${stages.map((x) => x.key).join(", ")}`);
  const data = b.data && typeof b.data === "object" && !Array.isArray(b.data) ? (b.data as Record<string, unknown>) : {};
  const [w] = await tx.insert(s.workItem).values({ typeId: type.id, contactId: contact.id, title: str(b.title, 200) ?? contact.name ?? type.nameAr, stage, data, source: "api" }).returning();
  await emit(tx, "item.created", { workItemId: w.id, contactId: contact.id, typeKey: type.key });
  return cardOut(w, type.key);
}

export async function getCard(tx: Tx, ref: string) {
  const n = Number(ref);
  if (!Number.isInteger(n)) throw new ApiError(404, "not_found", "card not found");
  const [r] = await tx.select({ w: s.workItem, type: s.workItemType }).from(s.workItem).innerJoin(s.workItemType, eq(s.workItemType.id, s.workItem.typeId)).where(eq(s.workItem.ref, n));
  if (!r) throw new ApiError(404, "not_found", "card not found");
  return r;
}

export async function updateCard(tx: Tx, ref: string, b: Record<string, unknown>) {
  const { w, type } = await getCard(tx, ref);
  const set: Partial<typeof s.workItem.$inferInsert> = { updatedAt: new Date(), lastActivityAt: new Date() };
  const stage = str(b.stage, 60);
  if (stage && stage !== w.stage) {
    if (!(type.stages as { key: string }[]).some((x) => x.key === stage)) throw new ApiError(422, "invalid", "unknown stage");
    set.stage = stage;
  }
  const status = str(b.status, 20);
  if (status && status !== w.status) {
    const { checkCloseReason } = await import("@/lib/work/service");
    const allowed = ((type.rules as { statuses?: string[] }).statuses ?? ["open", "won", "lost", "abandoned"]) as string[];
    if (!allowed.includes(status)) throw new ApiError(422, "invalid", `status must be one of: ${allowed.join(", ")}`);
    const reason = checkCloseReason(type as never, status as "won", str(b.reason, 300) ?? null);
    Object.assign(set, { status, statusReason: reason, closedAt: status === "open" ? null : new Date() });
  }
  if (b.data && typeof b.data === "object" && !Array.isArray(b.data)) set.data = { ...(w.data as object), ...(b.data as object) };
  const assignee = b.assignee_user_id === null ? null : str(b.assignee_user_id, 60);
  if (b.assignee_user_id !== undefined && assignee !== w.assigneeUserId) {
    if (assignee) {
      const [u] = await tx.select({ id: s.user.id }).from(s.user).where(and(eq(s.user.id, assignee), eq(s.user.active, true)));
      if (!u) throw new ApiError(422, "invalid", "assignee_user_id: no active employee with this id");
    }
    set.assigneeUserId = assignee ?? null; // the customer's owner follows (one responsible per customer)
  }
  const [u] = await tx.update(s.workItem).set(set).where(eq(s.workItem.id, w.id)).returning();
  if (set.assigneeUserId !== undefined) await emit(tx, "item.assigned", { workItemId: w.id, contactId: w.contactId, from: w.assigneeUserId, to: set.assigneeUserId });
  if (set.stage) await emit(tx, "item.stage_changed", { workItemId: w.id, contactId: w.contactId, from: w.stage, to: set.stage });
  if (set.status) await emit(tx, "item.status_changed", { workItemId: w.id, contactId: w.contactId, from: w.status, to: set.status, reason: set.statusReason });
  return cardOut(u, type.key);
}

export async function listCards(tx: Tx, u: URL) {
  const limit = Math.min(100, Math.max(1, Number(u.searchParams.get("limit")) || 25));
  const offset = Math.max(0, Number(u.searchParams.get("offset")) || 0);
  const type = u.searchParams.get("type");
  const status = u.searchParams.get("status");
  const stage = u.searchParams.get("stage");
  const contact = u.searchParams.get("contact_id");
  const rows = await tx
    .select({ w: s.workItem, key: s.workItemType.key })
    .from(s.workItem)
    .innerJoin(s.workItemType, eq(s.workItemType.id, s.workItem.typeId))
    .where(and(type ? eq(s.workItemType.key, type) : undefined, status ? sql`${s.workItem.status} = ${status}` : undefined, stage ? eq(s.workItem.stage, stage) : undefined, contact && /^[0-9a-f-]{36}$/i.test(contact) ? eq(s.workItem.contactId, contact) : undefined))
    .orderBy(desc(s.workItem.createdAt))
    .limit(limit)
    .offset(offset);
  return { items: rows.map((r) => cardOut(r.w, r.key)), limit, offset };
}
