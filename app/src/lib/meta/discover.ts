/**
 * What a sign-in really gave us. Meta's window saying "connected" only means the app was let in: which pages and accounts
 * we may use is learned here, from any portfolio the person chose, and every step that yields nothing says why.
 * The record (`Attempt`) holds ids, names, permission names and Meta's codes: never a token, a secret or Meta's own words.
 */
import { graph, MetaError, type TokenInfo } from "./graph";

export type AssetKind = "page" | "instagram";
export type Available = { kind: AssetKind; id: string; name: string; picture: string | null; /** The page an Instagram account is read and answered through. */ pageId?: string };

/** Permissions every sign-in needs beside its module's. The last one is what makes Meta list pages that a portfolio owns. */
export const BESIDE = ["pages_show_list", "pages_read_engagement", "business_management"];

export type Code = { kind: MetaError["kind"]; code: number; subcode: number; trace: string | null };
export type RejectReason = "not_chosen" | "no_page" | "refused";
export type Outcome = "ok" | "portfolio_permission" | "no_permission" | "refused" | "nothing_shared" | "cancelled" | "code" | "token" | "temporary" | "other";
export type Attempt = {
  outcome: Outcome;
  module: string | null;
  /** Whose access it is: a portfolio's (system user) or a person's. */
  access: "portfolio" | "person" | null;
  portfolio: { id: string; name: string | null } | null;
  /** Ids Meta named, per kind; `all` = it set no limit. */
  named: Record<AssetKind, { ids: string[]; all: boolean }>;
  received: { kind: AssetKind; id: string; name: string }[];
  rejected: { kind: AssetKind; id: string; name: string | null; reason: RejectReason; code: Code | null }[];
  missing: string[];
  failed: { step: string; code: Code }[];
};
export const emptyAttempt = (module: string | null): Attempt => ({ outcome: "other", module, access: null, portfolio: null, named: { page: { ids: [], all: false }, instagram: { ids: [], all: false } }, received: [], rejected: [], missing: [], failed: [] });
export const codeOf = (e: MetaError): Code => ({ kind: e.kind, code: e.code, subcode: e.subcode, trace: e.trace });

type Node = Record<string, unknown>;
const https = (v: unknown) => (typeof v === "string" && v.startsWith("https://") ? v : null);
const PAGE = "id,name,picture{url}", INSTAGRAM = "id,username,name,profile_picture_url";
const pageOf = (p: Node): Available => ({ kind: "page", id: String(p.id), name: String(p.name ?? p.id), picture: https(((p.picture as { data?: { url?: string } } | undefined)?.data ?? {}).url) });
const accountOf = (p: Node, pageId: string): Available => ({ kind: "instagram", id: String(p.id), name: p.username ? `@${String(p.username)}` : String(p.name ?? p.id), picture: https(p.profile_picture_url), pageId });

/** Fills `at` as it goes, so a sign-in that stops half way still leaves what was learned. Throws only when Meta is down or the token is dead. */
export async function discover(token: string, info: TokenInfo, needed: string[], at: Attempt): Promise<Available[]> {
  const soft = async <T>(step: string, fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch (e) {
      if (!(e instanceof MetaError)) throw e;
      at.failed.push({ step, code: codeOf(e) });
      if (e.kind !== "permission" && e.kind !== "refused") throw e;
      return null;
    }
  };
  const named = (prefix: string) => {
    const lists = Object.entries(info.targets).filter(([k]) => k.startsWith(prefix)).map(([, v]) => v);
    // A permission without a list covers every asset (developers.facebook.com/docs/graph-api/reference/debug_token).
    return { ids: [...new Set(lists.flat())].filter((x) => /^\d+$/.test(x)).slice(0, 100), all: lists.some((x) => !x.length) || (!lists.length && info.scopes.some((x) => x.startsWith(prefix))) };
  };
  at.access = info.type === "SYSTEM_USER" ? "portfolio" : info.type === "USER" ? "person" : null;
  at.named = { page: named("pages_"), instagram: named("instagram_") };
  at.missing = needed.filter((x) => !info.scopes.includes(x));

  // Which portfolio was chosen. Only a portfolio's token knows; its name is a courtesy.
  if (at.access !== "person") {
    const biz = String((await graph("GET", "/me", token, { fields: "client_business_id" }).catch(() => ({}) as Node)).client_business_id ?? "");
    if (/^\d+$/.test(biz)) at.portfolio = { id: biz, name: String((await graph("GET", `/${biz}`, token, { fields: "name" }).catch(() => ({}) as Node)).name ?? "") || null };
  }

  const ig = info.scopes.includes("instagram_basic") ? `,instagram_business_account{${INSTAGRAM}}` : "";
  const pages = new Map<string, Node>();
  for (const [step, path] of [["pages", "/me/accounts"], ["assigned_pages", "/me/assigned_pages"]] as const) {
    if (step === "assigned_pages" && (pages.size || at.access !== "portfolio")) continue;
    let after = "";
    for (let i = 0; i < 5; i++) {
      const r = await soft(step, () => graph("GET", path, token, { fields: PAGE + ig, limit: "100", ...(after ? { after } : {}) }));
      for (const p of Array.isArray(r?.data) ? (r.data as Node[]) : []) if (/^\d+$/.test(String(p.id))) pages.set(String(p.id), p);
      const next = r?.paging as { next?: string; cursors?: { after?: string } } | undefined;
      after = next?.next ? (next.cursors?.after ?? "") : "";
      if (!after) break;
    }
  }
  const out: Available[] = [];
  const reject = (kind: AssetKind, id: string, reason: RejectReason, name: string | null = null, code: Code | null = null) => at.rejected.push({ kind, id, name, reason, code });
  // Named by Meta but not in the list: asked for one by one.
  for (const id of at.named.page.ids.filter((x) => !pages.has(x))) {
    const p = await soft(`page ${id}`, () => graph("GET", `/${id}`, token, { fields: PAGE + ig }));
    if (p) pages.set(id, { ...p, id });
    else reject("page", id, "refused", null, at.failed.pop()!.code);
  }
  const allowed = (kind: AssetKind, id: string) => at.named[kind].all || at.named[kind].ids.includes(id);
  const seen = new Set<string>();
  for (const [id, p] of pages) {
    const page = pageOf(p);
    if (allowed("page", id)) out.push(page);
    else reject("page", id, "not_chosen", page.name);
    const acc = p.instagram_business_account as Node | undefined;
    if (!acc || !/^\d+$/.test(String(acc.id)) || seen.has(String(acc.id))) continue;
    const a = accountOf(acc, id);
    seen.add(a.id);
    if (!allowed("instagram", a.id)) reject("instagram", a.id, "not_chosen", a.name);
    // Its messages arrive and leave through its page, so without the page it cannot work.
    else if (!allowed("page", id)) reject("instagram", a.id, "no_page", a.name);
    else out.push(a);
  }
  for (const id of at.named.instagram.ids.filter((x) => !seen.has(x))) {
    const a = await soft(`instagram ${id}`, () => graph("GET", `/${id}`, token, { fields: INSTAGRAM }));
    if (a) reject("instagram", id, "no_page", accountOf({ ...a, id }, "").name);
    else reject("instagram", id, "refused", null, at.failed.pop()!.code);
  }
  at.received = out.map(({ kind, id, name }) => ({ kind, id, name }));
  at.outcome = out.length ? "ok"
    : at.missing.includes("pages_show_list") ? "no_permission"
    : at.missing.includes("business_management") ? "portfolio_permission"
    : at.rejected.length || at.failed.length ? "refused"
    : "nothing_shared";
  return out;
}
