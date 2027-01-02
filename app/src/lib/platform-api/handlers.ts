/**
 * What each platform endpoint does. Everything goes through the same services as the console, so rules,
 * limits, the log and the platform CRM behave the same whoever makes the change.
 *
 * Not reachable by any key, on purpose, because a leaked key could use them to take over the platform: making
 * keys, platform-team accounts and their access, the mail server, Google Drive and the recovery key, and the
 * keeping period of deleted companies.
 */
import { COUNTRY_CODES } from "@/lib/settings/country";
import { accessByCompany, lastPrivacyCheck } from "@/lib/privacy/check";
import { eq, ne, sql } from "drizzle-orm";
import { getDb, withSystem } from "@/db/client";
import * as s from "@/db/schema";
import { setUserNumbers } from "@/lib/admin/numbers";
import { reassignAll } from "@/lib/admin/reassign";
import { updateUser } from "@/lib/admin/users";
import { backupStatus, requestBackup } from "@/lib/backup/service";
import { archiveCompany, restoreCompany } from "@/lib/delete/service";
import { ApiError } from "@/lib/integrations/api";
import { API_SCOPES } from "@/lib/integrations/catalog";
import { createApiKey, listApiKeys, revokeApiKey } from "@/lib/integrations/service";
import { mailReady } from "@/lib/mail/mailer";
import { FEATURE_KEYS, FEATURES, HOUSE_PRESETS, PRESETS } from "@/lib/permissions/features";
import { createCompany, setCompanyFeatures, setUserPermissions, type PlatformUser } from "@/lib/platform/companies";
import { CONFIG_SECTIONS, getPlatformConfig, savePlatformSection, type ConfigSection } from "@/lib/platform/config";
import { demoCompanyId, demoSettings, resetDemo, setDemoLink } from "@/lib/platform/demo";
import { houseId } from "@/lib/platform/house";
import { listImports, startImport } from "@/lib/platform/imports";
import { pauseCompany, reactivateCompany, resumeCompany, stopCompany } from "@/lib/platform/lifecycle";
import * as people from "@/lib/platform/people";
import { audit, extrasOf, getPlans, offerRunning, PLAN_KEYS, savePlans, setCompanyExtras, setCompanyPlan, setCompanyService, subscriptionPrice, totalLimit, type PlanKey } from "@/lib/platform/plans";
import { companiesWithStats, platformAudit } from "@/lib/platform/stats";
import { getCompanySettings, saveSection, SECTIONS, type Section } from "@/lib/settings/company";
import { openapi } from "./openapi";
import { PLATFORM_EVENTS } from "./reference";
import { createPlatformWebhook, deletePlatformWebhook, listPlatformWebhooks, testPlatformWebhook, updatePlatformWebhook, type PlatformKey } from "./service";

export type Ctx = { key: PlatformKey; params: Record<string, string>; query: URLSearchParams; body: Record<string, unknown>; base: string };
type Handler = (c: Ctx) => Promise<unknown>;

/* ---------------- reading input ---------------- */

const bad = (m: string) => new ApiError(422, "invalid_value", m);
const has = (b: Record<string, unknown>, k: string) => b[k] !== undefined;
const text = (b: Record<string, unknown>, k: string, need = false) => {
  const v = b[k];
  if (v === undefined || v === null || v === "") {
    if (need) throw bad(`${k} is required`);
    return undefined;
  }
  if (typeof v !== "string") throw bad(`${k} must be text`);
  return v;
};
const bool = (b: Record<string, unknown>, k: string) => {
  if (!has(b, k)) return undefined;
  if (typeof b[k] !== "boolean") throw bad(`${k} must be true or false`);
  return b[k] as boolean;
};
const num = (b: Record<string, unknown>, k: string) => {
  if (!has(b, k)) return undefined;
  if (typeof b[k] !== "number" || !Number.isInteger(b[k]) || (b[k] as number) < 0) throw bad(`${k} must be a whole number`);
  return b[k] as number;
};
const list = (b: Record<string, unknown>, k: string, need = false) => {
  if (!has(b, k) && !need) return undefined;
  if (!Array.isArray(b[k]) || (b[k] as unknown[]).some((x) => typeof x !== "string")) throw bad(`${k} must be a list of text`);
  return b[k] as string[];
};
const obj = (v: unknown, k: string) => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw bad(`${k} must be an object`);
  return v as Record<string, unknown>;
};
/** "2027-01-31" as a moment in UAE time; null clears; undefined = not sent. */
function day(v: unknown, k: string, at: "00:00:00" | "23:59:59") {
  if (v === undefined || v === null) return v as undefined | null;
  const d = typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T${at}+04:00`) : null;
  // The round trip refuses days that do not exist, such as 31 February.
  if (!d || Number.isNaN(d.getTime()) || new Date(d.getTime() + 4 * 3600e3).toISOString().slice(0, 10) !== v) throw bad(`${k} must be a date like 2027-01-31`);
  return d;
}
const oneOf = <V extends string>(v: string | undefined | null, ok: readonly V[], k: string): V | undefined => {
  if (v === undefined || v === null || v === "") return undefined;
  if (!(ok as readonly string[]).includes(v)) throw bad(`${k} must be one of: ${ok.join(", ")}`);
  return v as V;
};
const page = (q: URLSearchParams) => {
  const n = (k: string, d: number, max: number) => Math.min(max, Math.max(k === "limit" ? 1 : 0, Math.floor(Number(q.get(k) ?? d)) || (k === "limit" ? d : 0)));
  return { limit: n("limit", 25, 100), offset: n("offset", 0, 1e9) };
};
const confirmed = (b: Record<string, unknown>) => {
  if (b.confirm !== "delete") throw new ApiError(422, "confirm_required", 'send "confirm": "delete" to delete');
};
/** Raw queries give the database's own date text; programs get ISO 8601 in UTC everywhere. */
const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);
const by = (c: Ctx) => c.key.by as PlatformUser;

/* ---------------- companies ---------------- */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A subscriber by id. The demo account is never reachable; the platform's own CRM only where it makes sense. */
async function company(c: Ctx, opts: { house?: boolean } = {}) {
  const id = c.params.id;
  const [row] = UUID.test(id) ? await getDb().select().from(s.company).where(eq(s.company.id, id)) : [];
  if (!row || row.isDemo || (row.isOperator && !opts.house)) throw new ApiError(404, "not_found", "company not found");
  return row;
}
type Row = Awaited<ReturnType<typeof companiesWithStats>>[number];
async function companyOut(rows: Row[], detail = false) {
  const plans = await getPlans();
  return rows.map((c) => {
    const plan = plans[c.plan as PlanKey];
    const x = extrasOf(c.limits);
    return {
      id: c.id, name: c.name, slug: c.slug, status: c.status, plan: c.plan,
      trial_ends_at: c.trialEndsAt, subscription_ends_at: c.subscriptionEndsAt, paused_at: c.pausedAt, resume_at: c.resumeAt, purge_at: c.purgeAt, created_at: c.createdAt,
      limits: { users: totalLimit(c.limits, "users"), numbers: totalLimit(c.limits, "numbers"), extra_users: x.extraUsers, extra_numbers: x.extraNumbers },
      usage: c.stats && { users: c.stats.users, active_users: c.stats.active_users, contacts: c.stats.contacts, numbers: c.stats.numbers, numbers_connected: c.stats.numbers_connected, open_cards: c.stats.open_cards, messages_30d: c.stats.messages_30d, last_sign_in_at: iso(c.stats.last_login) },
      ...(detail ? { features: Object.fromEntries(FEATURE_KEYS.map((k) => [k, (c.features as Record<string, boolean> | null)?.[k] !== false])), notes: c.notes, price: plan ? { monthly: subscriptionPrice(plan, x, "monthly"), yearly: subscriptionPrice(plan, x, "yearly") } : null } : {}),
    };
  });
}
async function oneCompany(c: Ctx, id: string) {
  const rows = (await companiesWithStats(by(c))).filter((x) => x.id === id);
  return (await companyOut(rows, true))[0];
}
const act = (fn: (c: Ctx, id: string) => Promise<unknown>): Handler => async (c) => {
  const { id } = await company(c);
  await fn(c, id);
  return oneCompany(c, id);
};

/* ---------------- users ---------------- */

/** Platform-team accounts are read-only here: changing one's email or password would hand over the whole platform. */
async function person(c: Ctx, change = true) {
  const p = await people.getPerson(by(c), c.params.id);
  if (!p) throw new ApiError(404, "not_found", "user not found");
  if (change && p.login.platformRole) throw new ApiError(403, "platform_account", "platform team accounts are managed inside the console only");
  return p;
}
async function seatOf(c: Ctx) {
  const p = await person(c);
  const seat = p.seats.find((x) => x.companyId === c.params.company_id);
  if (!seat) throw new ApiError(404, "not_found", "the user is not in this company");
  return { p, seat, actor: people.actorIn(by(c), seat.companyId) };
}
const presetName = (b: Record<string, unknown>) => oneOf(text(b, "preset"), Object.keys({ ...PRESETS, ...HOUSE_PRESETS }), "preset");
const assignment = (b: Record<string, unknown>): people.Assignment => {
  const companyId = text(b, "company_id", true)!;
  if (!UUID.test(companyId)) throw new ApiError(404, "not_found", "company not found");
  return { companyId, role: oneOf(text(b, "role"), ["admin", "agent"] as const, "role") ?? "agent", preset: presetName(b) };
};
async function personOut(c: Ctx, id: string) {
  const p = (await people.getPerson(by(c), id))!;
  const numbers = new Map<string, string[]>();
  for (const x of p.seats)
    numbers.set(x.companyId, await withSystem(x.companyId, async (tx) => {
      const own = await tx.select({ id: s.whatsappNumber.id }).from(s.whatsappNumber).where(eq(s.whatsappNumber.ownerUserId, x.row.id));
      const works = await tx.select({ id: s.numberHandler.numberId }).from(s.numberHandler).where(eq(s.numberHandler.userId, x.row.id));
      return [...new Set([...own, ...works].map((n) => n.id))];
    }));
  return {
    id: p.login.id, name: p.login.name, email: p.login.email, phone: p.login.phone, active: p.login.active, has_password: p.hasLogin, two_step: p.login.twoFactorEnabled, platform_role: p.login.platformRole,
    last_sign_in_at: p.sessions[0]?.at ?? null, open_sessions: p.sessions.length,
    companies: p.seats.map((x) => ({ company_id: x.companyId, company: x.company, user_id_in_company: x.row.id, role: x.row.role === "agent" ? "agent" : "admin", active: x.row.active, permissions: x.row.permissions, number_ids: numbers.get(x.companyId), default_number_id: x.row.defaultNumberId })),
  };
}

/* ---------------- settings ---------------- */

const OPEN_SECTIONS = CONFIG_SECTIONS.filter((k) => k !== "brand" && k !== "retention");
const COMPANY_SECTIONS = SECTIONS.filter((k) => k !== "mail");
/** Sends back only known fields, so a typing mistake is refused instead of ignored. */
function merge(current: Record<string, unknown>, change: Record<string, unknown>) {
  if (!Object.keys(change).length) throw bad("send at least one field");
  for (const k of Object.keys(change)) if (!(k in current)) throw bad(`unknown field: ${k}`);
  return { ...current, ...change };
}

export const HANDLERS: Record<string, Handler> = {
  "GET /me": async (c) => ({ name: c.key.name, scopes: c.key.scopes, allowed_ips: c.key.allowedIps, expires_at: c.key.expiresAt, platform_crm_company_id: await houseId() }),
  "GET /openapi.json": async (c) => openapi(c.base, (await getPlatformConfig()).general.name),

  "GET /companies": async (c) => {
    const { limit, offset } = page(c.query);
    const q = c.query.get("q")?.trim().toLowerCase();
    const status = oneOf(c.query.get("status"), ["active", "trial", "paused", "suspended", "cancelled", "archived"] as const, "status");
    const plan = oneOf(c.query.get("plan"), PLAN_KEYS, "plan");
    const before = day(c.query.get("ends_before") ?? undefined, "ends_before", "00:00:00");
    const rows = (await companiesWithStats(by(c))).filter((x) => {
      const ends = x.status === "trial" ? x.trialEndsAt : x.subscriptionEndsAt;
      return (status ? x.status === status : x.status !== "archived") && (!plan || x.plan === plan) && (!q || x.name.toLowerCase().includes(q) || x.slug.includes(q)) && (!before || (!!ends && ends < before));
    });
    return { items: await companyOut(rows.slice(offset, offset + limit)), total: rows.length, limit, offset };
  },
  "GET /companies/{id}": async (c) => oneCompany(c, (await company(c)).id),
  "POST /companies": async (c) => {
    const b = c.body;
    const owner = obj(b.owner, "owner");
    const cfg = (await getPlatformConfig()).newCompany;
    const plan = oneOf(text(b, "plan"), PLAN_KEYS, "plan") ?? cfg.plan;
    const paid = day(b.subscription_ends_on, "subscription_ends_on", "23:59:59");
    const free = (await getPlans())[plan].billing === "free";
    const days = num(b, "trial_days") ?? (paid || free ? 0 : cfg.trialDays);
    if (days > 365) throw bad("trial_days must be at most 365");
    if (paid && days) throw bad("send trial_days or subscription_ends_on, not both");
    if (free && (paid || days)) throw bad("this package has no trial or end date");
    const made = await createCompany(by(c), { name: text(b, "name", true)!, slug: text(b, "slug"), country: oneOf(text(b, "country"), COUNTRY_CODES, "country"), owner: { name: text(owner, "name", true)!, email: text(owner, "email", true)!, password: text(owner, "password") ?? "" } });
    await setCompanyPlan(c.key.by, made.companyId, plan);
    if (days) await setCompanyService(c.key.by, made.companyId, { status: "trial", trialEndsAt: new Date(Date.now() + days * 86_400_000) });
    if (paid) await setCompanyService(c.key.by, made.companyId, { status: "active", subscriptionEndsAt: paid });
    return { ...(await oneCompany(c, made.companyId)), owner_user_id: made.ownerId, invitation: made.mail };
  },
  "PATCH /companies/{id}": act(async (c, id) => {
    const b = c.body;
    const v = { status: oneOf(text(b, "status"), ["active", "trial", "suspended"] as const, "status"), subscriptionEndsAt: day(b.subscription_ends_on, "subscription_ends_on", "23:59:59"), trialEndsAt: day(b.trial_ends_on, "trial_ends_on", "23:59:59"), notes: has(b, "notes") ? (text(b, "notes") ?? null) : undefined };
    if (Object.values(v).every((x) => x === undefined)) throw bad("send at least one field");
    await setCompanyService(c.key.by, id, v);
  }),
  "POST /companies/{id}/plan": act(async (c, id) => setCompanyPlan(c.key.by, id, oneOf(text(c.body, "plan", true), PLAN_KEYS, "plan")!)),
  "PATCH /companies/{id}/features": act(async (c, id) => {
    const f = obj(c.body.features, "features");
    for (const [k, v] of Object.entries(f)) {
      if (!(FEATURE_KEYS as readonly string[]).includes(k)) throw bad(`unknown feature: ${k}`);
      if (typeof v !== "boolean") throw bad(`${k} must be true or false`);
    }
    if (!Object.keys(f).length) throw bad("send at least one feature");
    const [cur] = await getDb().select({ f: s.company.features }).from(s.company).where(eq(s.company.id, id));
    await setCompanyFeatures(by(c), id, { ...(cur.f as object), ...f });
  }),
  "PATCH /companies/{id}/extras": act(async (c, id) => {
    const [cur] = await getDb().select({ l: s.company.limits }).from(s.company).where(eq(s.company.id, id));
    const x = extrasOf(cur.l);
    await setCompanyExtras(c.key.by, id, { extraNumbers: num(c.body, "extra_numbers") ?? x.extraNumbers, extraUsers: num(c.body, "extra_users") ?? x.extraUsers });
  }),
  "POST /companies/{id}/pause": act(async (c, id) => pauseCompany(c.key.by, id, { resumeAt: day(c.body.resume_on, "resume_on", "00:00:00") ?? null, extend: bool(c.body, "extend") ?? true })),
  "POST /companies/{id}/resume": act(async (c, id) => resumeCompany(c.key.by, id)),
  "POST /companies/{id}/stop": act(async (c, id) => stopCompany(c.key.by, id)),
  "POST /companies/{id}/reactivate": act(async (c, id) => reactivateCompany(c.key.by, id)),
  "DELETE /companies/{id}": async (c) => {
    confirmed(c.body);
    const { id } = await company(c);
    return { id, status: "archived", purge_at: await archiveCompany(c.key.by as { id: string; platformRole: string }, id, "delete") };
  },
  "POST /companies/{id}/restore": act(async (c, id) => restoreCompany(c.key.by as { id: string; platformRole: string }, id)),

  "GET /companies/{id}/numbers": async (c) => {
    const { id } = await company(c);
    const rows = await withSystem(id, (tx) => tx.select({ id: s.whatsappNumber.id, label: s.whatsappNumber.label, phone: s.whatsappNumber.phone, type: s.whatsappNumber.type, status: s.whatsappNumber.status, status_at: s.whatsappNumber.lastStatusAt, last_sync_at: s.whatsappNumber.lastSyncAt, link_refused: s.whatsappNumber.linkRefused }).from(s.whatsappNumber).where(ne(s.whatsappNumber.status, "archive")));
    return { items: rows };
  },
  "GET /companies/{id}/settings": async (c) => {
    const { id } = await company(c);
    return withSystem(id, (tx) => getCompanySettings(tx));
  },
  "PATCH /companies/{id}/settings/{section}": async (c) => {
    const { id } = await company(c);
    const section = oneOf(c.params.section, COMPANY_SECTIONS, "section") as Exclude<Section, "mail">;
    const cur = await withSystem(id, (tx) => getCompanySettings(tx));
    await saveSection(people.actorIn(c.key.by, id), section, merge(cur[section] as Record<string, unknown>, c.body));
    return (await withSystem(id, (tx) => getCompanySettings(tx)))[section];
  },
  "GET /companies/{id}/api-keys": async (c) => {
    const { id } = await company(c, { house: true });
    return { items: (await listApiKeys(people.actorIn(c.key.by, id))).map((k) => ({ id: k.id, name: k.name, prefix: k.prefix, scopes: k.scopes, created_at: k.createdAt, last_used_at: k.lastUsedAt, revoked_at: k.revokedAt })), scopes: API_SCOPES };
  },
  "POST /companies/{id}/api-keys": async (c) => {
    const { id } = await company(c, { house: true });
    const scopes = list(c.body, "scopes", true)!;
    const wrong = scopes.find((x) => !API_SCOPES.includes(x));
    if (wrong) throw bad(`unknown permission: ${wrong}`);
    const name = text(c.body, "name", true)!;
    const key = await createApiKey(people.actorIn(c.key.by, id), { name, scopes });
    await audit(getDb(), id, c.key.by, "platform.company_key", { name, scopes });
    return { key, base_url: c.base.replace(/\/api\/platform\/v1$/, "/api/v1") };
  },
  "DELETE /companies/{id}/api-keys/{key_id}": async (c) => {
    const { id } = await company(c, { house: true });
    const actor = people.actorIn(c.key.by, id);
    if (!(await listApiKeys(actor)).some((k) => k.id === c.params.key_id)) throw new ApiError(404, "not_found", "key not found");
    await revokeApiKey(actor, c.params.key_id);
    return { revoked: true };
  },
  "GET /companies/{id}/imports": async (c) => ({ items: await listImports(by(c), (await company(c)).id) }),
  "POST /companies/{id}/imports": async (c) => {
    const { id } = await company(c);
    const b = c.body;
    return { id: await startImport(by(c), { companyId: id, locationId: text(b, "location_id", true)!, token: text(b, "token", true)!, steps: list(b, "steps", true)!, locationName: text(b, "location_name"), since: text(b, "since") }) };
  },

  "GET /users": async (c) => {
    const company = c.query.get("company_id") ?? undefined;
    const p = Math.max(1, Math.floor(Number(c.query.get("page"))) || 1);
    const rows = await people.listPeople(by(c), { q: c.query.get("q")?.slice(0, 100), company, type: oneOf(c.query.get("type"), ["platform", "company", "multi"] as const, "type"), role: oneOf(c.query.get("role"), ["admin", "agent"] as const, "role"), status: oneOf(c.query.get("status"), ["active", "inactive", "invited"] as const, "status"), page: p });
    return {
      items: rows.map((u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, platform_role: u.platform_role, active: u.active, has_password: u.has_login, last_sign_in_at: iso(u.last_login), companies: u.seats.map((x) => ({ company_id: x.company_id, company: x.company, user_id_in_company: x.id, role: x.role === "agent" ? "agent" : "admin", active: x.active })) })),
      total: rows[0]?.total ?? 0, page: p, per_page: people.PEOPLE_PAGE,
    };
  },
  "GET /users/{id}": async (c) => personOut(c, (await person(c, false)).login.id),
  "POST /users": async (c) => {
    const b = c.body;
    if (!Array.isArray(b.companies) || !b.companies.length) throw bad("companies must be a list with at least one company");
    const id = await people.createPerson(by(c), { name: text(b, "name", true)!, email: text(b, "email", true)!, phone: text(b, "phone"), password: text(b, "password"), companies: b.companies.map((x) => assignment(obj(x, "companies"))) });
    return personOut(c, id);
  },
  "PATCH /users/{id}": async (c) => {
    const p = await person(c);
    const b = c.body;
    if (!["name", "email", "phone", "active"].some((k) => has(b, k))) throw bad("send at least one field");
    // Whoever controls the email can reset the password, so it needs the same permission as setting one.
    if (has(b, "email") && !c.key.scopes.includes("users:access")) throw new ApiError(403, "missing_scope", "changing an email also needs the users:access permission");
    await people.updatePerson(by(c), p.login.id, { name: text(b, "name") ?? p.login.name, email: text(b, "email") ?? p.login.email, phone: has(b, "phone") ? text(b, "phone") : (p.login.phone ?? undefined), active: bool(b, "active") ?? (p.login.active || !p.hasLogin) });
    return personOut(c, p.login.id);
  },
  "POST /users/{id}/companies": async (c) => {
    const p = await person(c);
    const seatId = await people.assignCompany(by(c), p.login.id, assignment(c.body));
    return personOut(c, seatId);
  },
  "PATCH /users/{id}/companies/{company_id}": async (c) => {
    const { p, seat, actor } = await seatOf(c);
    const b = c.body;
    if (!["role", "preset", "active", "permissions", "number_ids", "default_number_id", "max_discount_pct"].some((k) => has(b, k))) throw bad("send at least one field");
    if (has(b, "preset") && has(b, "permissions")) throw bad("send preset or permissions, not both");
    const role = oneOf(text(b, "role"), ["admin", "agent"] as const, "role");
    const active = bool(b, "active");
    const preset = presetName(b);
    const perms = has(b, "permissions") ? obj(b.permissions, "permissions") : preset ? { ...PRESETS, ...HOUSE_PRESETS }[preset] : null;
    // A table in the wrong shape would be read as "nothing allowed": refuse it instead.
    if (has(b, "permissions"))
      for (const [k, v] of Object.entries(perms!)) {
        if (!(FEATURE_KEYS as readonly string[]).includes(k)) throw bad(`unknown feature: ${k}`);
        if (!["hidden", "read", "write"].includes(String((v as { level?: unknown } | null)?.level))) throw bad(`permissions.${k} must look like {"level":"read"} (hidden, read or write)`);
      }
    const ids = list(b, "number_ids");
    if (active !== undefined && p.seats.length === 1) throw bad("this is their only company: use PATCH /users/{id} with active");
    if (role || active !== undefined) await updateUser(actor, seat.row.id, { role: role ?? (seat.row.role === "agent" ? "agent" : "admin"), active: active ?? seat.row.active, phone: seat.row.phone ?? "" });
    if (perms || has(b, "max_discount_pct")) {
      const cap = b.max_discount_pct === null ? null : has(b, "max_discount_pct") ? Number(b.max_discount_pct) : undefined;
      if (typeof cap === "number" && !(cap >= 0 && cap <= 100)) throw bad("max_discount_pct is between 0 and 100, or null");
      await setUserPermissions(actor, seat.row.id, perms ?? seat.row.permissions, undefined, { maxDiscount: cap });
    }
    if (ids || has(b, "default_number_id")) {
      const cur = (await personOut(c, p.login.id)).companies.find((x) => x.company_id === seat.companyId)!;
      await setUserNumbers(actor, seat.row.id, ids ?? cur.number_ids ?? [], has(b, "default_number_id") ? (text(b, "default_number_id") ?? null) : seat.row.defaultNumberId);
    }
    return personOut(c, p.login.id);
  },
  "POST /users/{id}/companies/{company_id}/handover": async (c) => {
    const { seat, actor } = await seatOf(c);
    const what = list(c.body, "what") ?? ["contacts", "cards", "tasks", "numbers"];
    what.forEach((x) => oneOf(x, ["contacts", "cards", "tasks", "numbers"], "what"));
    const r = await reassignAll(actor, seat.row.id, text(c.body, "to_user_id") ?? null, { contacts: what.includes("contacts"), items: what.includes("cards"), tasks: what.includes("tasks"), numbers: what.includes("numbers") });
    return { contacts: r.contacts, cards: r.items, tasks: r.tasks, numbers: r.numbers };
  },
  "DELETE /users/{id}/companies/{company_id}": async (c) => {
    confirmed(c.body);
    const { p, seat } = await seatOf(c);
    await people.removeFromCompany(by(c), p.login.id, seat.companyId, "delete");
    return { removed: true, account_deleted: p.seats.length === 1 };
  },
  "POST /users/{id}/password": async (c) => {
    const p = await person(c);
    await people.resetPersonPassword(by(c), p.login.id, text(c.body, "password", true)!);
    return { done: true };
  },
  "POST /users/{id}/send-link": async (c) => {
    const p = await person(c);
    await people.sendPersonLink(by(c), p.login.id);
    return { sent: p.hasLogin ? "reset" : "invitation" };
  },
  "POST /users/{id}/sign-out": async (c) => {
    const p = await person(c);
    await people.signOutPerson(by(c), p.login.id);
    return { done: true };
  },

  "GET /plans": async () => {
    const plans = await getPlans();
    return { items: PLAN_KEYS.map((k) => planOut(k, plans[k])), features: FEATURES.map((f) => ({ key: f.key, name_ar: f.labelAr, name_en: f.labelEn })) };
  },
  "PATCH /plans/{key}": async (c) => {
    const k = oneOf(c.params.key, PLAN_KEYS, "key")!;
    const b = c.body;
    const cur = (await getPlans())[k];
    const features = list(b, "features");
    const wrong = features?.find((f) => !(FEATURE_KEYS as readonly string[]).includes(f));
    if (wrong) throw bad(`unknown feature: ${wrong}`);
    if (!["name_ar", "name_en", "features", "limits", "pricing"].some((x) => has(b, x))) throw bad("send at least one field");
    const limits = has(b, "limits") ? merge(cur.limits, obj(b.limits, "limits")) : cur.limits;
    for (const [x, v] of Object.entries(limits)) if (v !== null && (typeof v !== "number" || v < 0)) throw bad(`limits.${x} must be a number or null`);
    const pr = has(b, "pricing") ? obj(b.pricing, "pricing") : {};
    const pricing = has(b, "pricing") ? { ...merge(cur.pricing, pr), offer: has(pr, "offer") ? merge(cur.pricing.offer, obj(pr.offer, "pricing.offer")) : cur.pricing.offer } : cur.pricing;
    // savePlans keeps a value left null, so "no limit" is written as 0, which it stores and reads as none.
    const saved = await savePlans(c.key.by, { [k]: { nameAr: text(b, "name_ar"), nameEn: text(b, "name_en"), features: features ?? cur.features, limits: Object.fromEntries(Object.entries(limits).map(([x, v]) => [x, v === null ? "" : v])), pricing } }, undefined, bool(b, "apply_to_current") ?? false);
    return planOut(k, saved[k]);
  },

  "GET /settings": async () => {
    const cfg = await getPlatformConfig();
    return Object.fromEntries(OPEN_SECTIONS.map((k) => [k, cfg[k]]));
  },
  "PATCH /settings/{section}": async (c) => {
    const section = oneOf(c.params.section, OPEN_SECTIONS, "section") as ConfigSection;
    return savePlatformSection(c.key.by, section, merge((await getPlatformConfig())[section] as Record<string, unknown>, c.body)).catch((e: Error) => {
      throw bad(`invalid value: ${e.message}`);
    });
  },
  "GET /reports/overview": async (c) => {
    const all = await companiesWithStats(by(c), undefined, "reports");
    const live = all.filter((x) => x.status !== "archived");
    const plans = await getPlans();
    const count = (f: (x: Row) => string) => live.reduce<Record<string, number>>((o, x) => ({ ...o, [f(x)]: (o[f(x)] ?? 0) + 1 }), {});
    const sum = (k: "users" | "active_users" | "contacts" | "numbers" | "numbers_connected" | "messages_30d") => live.reduce((n, x) => n + (x.stats?.[k] ?? 0), 0);
    const income: Record<string, number> = {};
    for (const x of live.filter((y) => y.status === "active")) {
      const p = plans[x.plan as PlanKey] && subscriptionPrice(plans[x.plan as PlanKey], extrasOf(x.limits), "monthly");
      if (p) income[p.currency] = Math.round(((income[p.currency] ?? 0) + p.total) * 1000) / 1000;
    }
    return { companies: live.length, by_status: count((x) => x.status), by_plan: count((x) => x.plan), users: sum("users"), active_users: sum("active_users"), contacts: sum("contacts"), numbers: sum("numbers"), numbers_connected: sum("numbers_connected"), messages_30d: sum("messages_30d"), expected_monthly_income: income };
  },
  "GET /reports/companies": async (c) => ({ items: (await companyOut((await companiesWithStats(by(c), undefined, "reports")).filter((x) => x.status !== "archived"))).map((x) => ({ id: x.id, name: x.name, plan: x.plan, status: x.status, ...x.usage })) }),
  "GET /audit": async (c) => {
    const rows = await platformAudit(by(c), Number(c.query.get("before")) || null);
    return { items: rows.map((r) => ({ id: Number(r.id), at: iso(r.at), company_id: r.company_id, actor_user_id: r.actor_user_id, action: r.action.replace(/^platform\./, ""), entity_id: r.entity_id, data: r.data })) };
  },

  "GET /system": async (c) => {
    const [mail, b, all] = await Promise.all([mailReady(), backupStatus(), companiesWithStats(by(c))]);
    await getDb().execute(sql`select 1`);
    return { database: true, mail_ready: mail, backup: { on: b.on, last_at: b.lastAt, sets: b.sets, running: b.running, error: b.error }, numbers_disconnected: all.filter((x) => x.stats?.numbers_down).map((x) => ({ company_id: x.id, company: x.name, count: x.stats!.numbers_down })) };
  },
  "GET /privacy": async () => {
    const [last, companies] = await Promise.all([lastPrivacyCheck(), accessByCompany()]);
    return {
      last_check: last && { at: last.at, companies: last.companies, people: last.people, differences: last.leaks.map((l) => ({ company_id: l.companyId, company: l.company, person: l.person, what: l.what, count: l.n })), failed: last.failed },
      companies: companies.map((c) => ({ company_id: c.id, company: c.name, people: c.people.map((p) => ({ id: p.id, name: p.name, role: p.role === "agent" ? "employee" : "manager", reads_chats: p.chats, sees_all_customers: p.allCustomers })) })),
    };
  },
  "POST /system/backup": async () => {
    await requestBackup().catch(() => {
      throw new ApiError(409, "backup_off", "backups are switched off in the platform settings");
    });
    return { requested: true };
  },
  "GET /demo": demoOut,
  "PATCH /demo": async (c) => {
    if (!(await demoCompanyId())) throw new ApiError(404, "not_found", "there is no demo account yet");
    const on = bool(c.body, "link_on");
    if (on === undefined) throw bad("link_on is required");
    await setDemoLink(c.key.by, on, bool(c.body, "renew") ?? false);
    return demoOut(c);
  },
  "POST /demo/reset": async (c) => {
    if (!(await demoCompanyId())) throw new ApiError(404, "not_found", "there is no demo account yet");
    await resetDemo(c.key.by);
    return { reset: true };
  },

  "GET /webhooks": async (c) => ({ items: (await listPlatformWebhooks(c.key.by)).map((h) => ({ id: h.id, name: h.name, url: h.url, events: h.events, active: h.active, failures: h.failures, last_status: h.lastStatus, last_at: h.lastAt, deliveries: h.deliveries.map((d) => ({ id: d.id, event: d.event, status: d.status, attempts: d.attempts, response_code: d.responseCode, error: d.error, created_at: d.createdAt })) })), events: PLATFORM_EVENTS.map((e) => e.key) }),
  "POST /webhooks": async (c) => createPlatformWebhook(c.key.by, { url: text(c.body, "url", true)!, name: text(c.body, "name"), events: events(c.body, true)! }),
  "PATCH /webhooks/{id}": async (c) => {
    await updatePlatformWebhook(c.key.by, hookId(c), { url: text(c.body, "url"), name: text(c.body, "name"), events: events(c.body), active: bool(c.body, "active") });
    return { updated: true };
  },
  "POST /webhooks/{id}/test": async (c) => {
    await testPlatformWebhook(c.key.by, hookId(c));
    return { queued: true };
  },
  "DELETE /webhooks/{id}": async (c) => {
    await deletePlatformWebhook(c.key.by, hookId(c));
    return { deleted: true };
  },
};

function hookId(c: Ctx) {
  if (!UUID.test(c.params.id)) throw new ApiError(404, "not_found", "webhook not found");
  return c.params.id;
}
function events(b: Record<string, unknown>, need = false) {
  const e = list(b, "events", need);
  const wrong = e?.find((x) => !PLATFORM_EVENTS.some((y) => y.key === x));
  if (wrong) throw bad(`unknown event: ${wrong}`);
  return e;
}
const planOut = (k: PlanKey, p: Awaited<ReturnType<typeof getPlans>>[PlanKey]) => ({ key: k, name_ar: p.nameAr, name_en: p.nameEn, billing: p.billing, features: p.features, limits: p.limits, pricing: p.pricing, offer_running: offerRunning(p.pricing) });
async function demoOut(c: Ctx) {
  const [id, st] = [await demoCompanyId(), await demoSettings()];
  return { exists: !!id, link_on: st.linkOn, link: st.linkOn && st.linkToken ? `${c.base.replace(/\/api\/platform\/v1$/, "")}/demo/${st.linkToken}` : null, reset_at: st.resetAt };
}
