import { createHmac } from "node:crypto";
import { metaAppSecret, metaAppStatus } from "./app";

type Json = Record<string, unknown>;

/** What went wrong at Meta. Carries Meta's code only: their text can quote a token or a customer. */
export class MetaError extends Error {
  constructor(
    readonly code: number,
    readonly kind: "token" | "permission" | "rate" | "temporary" | "refused",
    readonly subcode = 0,
    /** Meta's number for the failed call, which its support asks for. Not a secret. */
    readonly trace: string | null = null,
  ) {
    super(`meta ${kind} (${code})`);
    this.name = "MetaError";
  }
}
const kindOf = (code: number, status: number): MetaError["kind"] =>
  code === 190 || code === 102 ? "token" : code === 10 || (code >= 200 && code < 300) || code === 3 ? "permission" : [4, 17, 32, 613, 80001, 80002, 80006, 130429].includes(code) || status === 429 ? "rate" : code === 1 || code === 2 || status >= 500 ? "temporary" : "refused";

let http: typeof fetch = (...a) => fetch(...a);
/** Tests replace Meta with a fake. */
export function setGraphFetchForTests(f: typeof fetch | null) {
  http = f ?? ((...a) => fetch(...a));
}

async function send(url: URL, init: RequestInit): Promise<Json> {
  let res: Response;
  try {
    res = await http(url, { ...init, signal: AbortSignal.timeout(20_000), redirect: "error" });
  } catch {
    throw new MetaError(0, "temporary");
  }
  const b = (await res.json().catch(() => ({}))) as Json;
  if (!res.ok || b.error) {
    const err = (b.error ?? {}) as Json, code = Number(err.code ?? 0) || 0, trace = String(err.fbtrace_id ?? "");
    throw new MetaError(code, kindOf(code, res.status), Number(err.error_subcode ?? 0) || 0, /^[\w-]{1,40}$/.test(trace) ? trace : null);
  }
  return b;
}

async function base() {
  const [app, secret] = await Promise.all([metaAppStatus(), metaAppSecret()]);
  if (!app || !secret) throw new Error("meta_not_set_up");
  return { app, secret, root: `https://graph.facebook.com/${app.graphVersion}` };
}

/** One call to the Graph API. The token travels in the header, with the proof that it is our server calling. */
export async function graph(method: "GET" | "POST" | "DELETE", path: string, token: string, params: Record<string, string> = {}, body?: Json): Promise<Json> {
  if (!/^\/[\w/.-]+$/.test(path) || path.includes("..")) throw new Error("bad graph path");
  const { secret, root } = await base();
  const url = new URL(root + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set("appsecret_proof", createHmac("sha256", secret).update(token).digest("hex"));
  return send(url, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
}

/** A call about the app itself, with the app's own token. Values go in the body, so a token never sits in an address. */
export async function appCall(method: "GET" | "POST", edge: "subscriptions", params: Record<string, string> = {}): Promise<Json> {
  const { app, secret, root } = await base();
  return send(new URL(`${root}/${app.appId}/${edge}`), { method, headers: { Authorization: `Bearer ${app.appId}|${secret}` }, body: method === "POST" ? new URLSearchParams(params) : undefined });
}

/** Meta's official sign-in page, with the configuration (permissions and asset kinds) made for this module. */
export async function signInUrl(configId: string, redirectUri: string, state: string) {
  const { app } = await base();
  const u = new URL(`https://www.facebook.com/${app.graphVersion}/dialog/oauth`);
  for (const [k, v] of Object.entries({ client_id: app.appId, config_id: configId, redirect_uri: redirectUri, state, response_type: "code", override_default_response_type: "true" })) u.searchParams.set(k, v);
  return u.toString();
}

export async function exchangeCode(code: string, redirectUri: string) {
  const { app, secret, root } = await base();
  const u = new URL(`${root}/oauth/access_token`);
  for (const [k, v] of Object.entries({ client_id: app.appId, client_secret: secret, code, redirect_uri: redirectUri })) u.searchParams.set(k, v);
  const token = (await send(u, { method: "GET" })).access_token;
  if (typeof token !== "string" || !token) throw new MetaError(0, "refused");
  return token;
}

/** A person's token lives an hour or two, and so would the page tokens taken from it; this one lasts. A portfolio's token needs none of this. */
export async function longLived(token: string) {
  const { app, secret, root } = await base();
  const u = new URL(`${root}/oauth/access_token`);
  for (const [k, v] of Object.entries({ grant_type: "fb_exchange_token", client_id: app.appId, client_secret: secret, fb_exchange_token: token })) u.searchParams.set(k, v);
  const t = (await send(u, { method: "GET" })).access_token;
  return typeof t === "string" && t ? t : token;
}

export type TokenInfo = { /** USER, SYSTEM_USER (a portfolio's) or PAGE. */ type: string; userId: string; scopes: string[]; expiresAt: Date | null; /** Assets shared per permission; a permission without a list covers all of them. */ targets: Record<string, string[]> };
/** Asks Meta about a token: ours, valid, its permissions and the assets it reaches. */
export async function inspectToken(token: string): Promise<TokenInfo> {
  const { app, secret, root } = await base();
  const u = new URL(`${root}/debug_token`);
  u.searchParams.set("input_token", token);
  const d = ((await send(u, { method: "GET", headers: { Authorization: `Bearer ${app.appId}|${secret}` } })).data ?? {}) as Json;
  if (d.is_valid !== true || String(d.app_id) !== app.appId) throw new MetaError(190, "token");
  const list = Array.isArray(d.granular_scopes) ? (d.granular_scopes as { scope?: string; target_ids?: unknown[] }[]) : [];
  const exp = Number(d.expires_at ?? 0);
  return {
    type: String(d.type ?? "").toUpperCase(),
    userId: String(d.user_id ?? ""),
    scopes: Array.isArray(d.scopes) ? d.scopes.map(String) : [],
    expiresAt: exp > 0 ? new Date(exp * 1000) : null,
    targets: Object.fromEntries(list.filter((x) => x.scope).map((x) => [x.scope!, (x.target_ids ?? []).map(String)])),
  };
}
