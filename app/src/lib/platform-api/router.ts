import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { ApiError } from "@/lib/integrations/api";
import { publicBase } from "@/lib/public-url";
import { HANDLERS } from "./handlers";
import { PLATFORM_ENDPOINTS, type PEndpoint } from "./reference";
import { authenticatePlatformKey, ipAllowed, type PlatformKey } from "./service";

const LIMIT = 120;
const hits = new Map<string, { n: number; at: number }>();
function rateLimit(id: string) {
  const now = Date.now();
  const h = hits.get(id);
  if (!h || now - h.at > 60_000) hits.set(id, { n: 1, at: now });
  else if (++h.n > LIMIT) throw new ApiError(429, "rate_limited", `too many requests: at most ${LIMIT} a minute per key`);
}

const ROUTES = PLATFORM_ENDPOINTS.flatMap((g) => g.endpoints).map((e) => ({ e, parts: e.path.slice(1).split("/") }));
/** The endpoint for a method and path. A fixed word wins over a {parameter}. */
export function matchEndpoint(method: string, path: string[]): { e: PEndpoint; params: Record<string, string> } | null {
  let best: { e: PEndpoint; params: Record<string, string>; fixed: number } | null = null;
  for (const { e, parts } of ROUTES) {
    if (e.method !== method || parts.length !== path.length) continue;
    const params: Record<string, string> = {};
    let fixed = 0;
    if (!parts.every((p, i) => (p.startsWith("{") ? ((params[p.slice(1, -1)] = path[i]), true) : (fixed++, p === path[i])))) continue;
    if (!best || fixed > best.fixed) best = { e, params, fixed };
  }
  return best && { e: best.e, params: best.params };
}

/** Service messages as status codes programs can act on. Database details never leave the server. */
export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  const m = e instanceof Error ? e.message : "error";
  const cause = (e as { cause?: { code?: string } } | null)?.cause;
  if (cause?.code === "23505") return new ApiError(409, "conflict", "already exists");
  if (cause?.code?.startsWith("22")) return new ApiError(422, "invalid_value", "a value has the wrong form");
  if (cause || m.startsWith("Failed query")) {
    console.error("platform api", e);
    return new ApiError(500, "server_error", "something went wrong on our side");
  }
  if (m === "forbidden") return new ApiError(403, "forbidden", m);
  if (/not found/i.test(m)) return new ApiError(404, "not_found", m);
  if (/already|من قبل|له حساب|cannot be|not paused|first$/i.test(m)) return new ApiError(409, "conflict", m);
  return new ApiError(422, "invalid_value", m);
}

/** Our proxy adds the caller's address last; anything before it was sent by the caller and proves nothing. */
const callerIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || null;

async function readBody(req: Request): Promise<Record<string, unknown>> {
  if (req.method === "GET") return {};
  const raw = await req.text();
  if (raw.length > 1_000_000) throw new ApiError(413, "too_large", "the body is too large");
  if (!raw.trim()) return {};
  try {
    const b = JSON.parse(raw);
    if (b && typeof b === "object" && !Array.isArray(b)) return b;
  } catch {}
  throw new ApiError(400, "invalid_json", "the body must be a JSON object");
}

/** Every call to the platform API comes through here: key, address, permission, limit, then the endpoint. */
export async function platformApi(req: Request, path: string[]) {
  const ip = callerIp(req);
  let key: PlatformKey | null = null;
  let status = 200;
  let error: string | null = null;
  let res: Response;
  try {
    key = await authenticatePlatformKey((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim());
    if (!key) throw new ApiError(401, "unauthorized", "missing, wrong, expired or revoked key");
    if (!ipAllowed(key.allowedIps, ip)) throw new ApiError(403, "ip_not_allowed", `this key may not be used from ${ip ?? "an unknown address"}`);
    rateLimit(key.id);
    const m = matchEndpoint(req.method, path);
    if (!m) throw new ApiError(404, "unknown_endpoint", "there is no such endpoint");
    if (m.e.scope && !key.scopes.includes(m.e.scope)) throw new ApiError(403, "missing_scope", `this key lacks the ${m.e.scope} permission`);
    const data = await HANDLERS[`${m.e.method} ${m.e.path}`]({ key, params: m.params, query: new URL(req.url).searchParams, body: await readBody(req), base: `${publicBase(req)}/api/platform/v1` });
    status = m.e.creates ? 201 : 200;
    res = NextResponse.json(m.e.path === "/openapi.json" ? data : { data }, { status });
  } catch (e) {
    const x = toApiError(e);
    status = x.status;
    error = x.code;
    res = NextResponse.json({ error: { code: x.code, message: x.message } }, { status });
  }
  res.headers.set("cache-control", "no-store");
  if (key) {
    const db = getDb();
    await db.update(s.platformApiKey).set({ lastUsedAt: new Date(), lastIp: ip }).where(eq(s.platformApiKey.id, key.id)).catch(() => null);
    // Changes and refusals are logged; plain reading is not. Never the body: it can hold passwords.
    if (req.method !== "GET" || status >= 400) await db.insert(s.platformApiLog).values({ keyId: key.id, method: req.method, path: `/${path.join("/")}`.slice(0, 300), status, error, ip }).catch((e) => console.error("platform api log failed", e));
  }
  return res;
}
