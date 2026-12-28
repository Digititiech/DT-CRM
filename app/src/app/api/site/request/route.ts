import { LeadError, receiveLead } from "@/lib/platform/leads";

export const dynamic = "force-dynamic";
const HOUR = 3600e3, LIMIT = 5;
const seen = new Map<string, number[]>();

/** The sales page's request form. Public, so: a hidden trap field, a size limit and five requests an hour per address. */
export async function POST(req: Request) {
  const say = (status: number, body: object) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
  const raw = await req.text();
  if (raw.length > 10_000) return say(413, { error: "failed" });
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(raw);
    if (!b || typeof b !== "object") throw 0;
  } catch {
    return say(400, { error: "failed" });
  }
  if (b.website) return say(200, { ok: true }); // a robot filled the hidden field
  const ip = req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "?";
  const now = Date.now();
  const mine = (seen.get(ip) ?? []).filter((t) => now - t < HOUR);
  if (mine.length >= LIMIT) return say(429, { error: "many" });
  try {
    await receiveLead(b);
    if (seen.size > 5000) seen.clear();
    seen.set(ip, [...mine, now]);
    return say(200, { ok: true });
  } catch (e) {
    if (e instanceof LeadError) return say(422, { error: e.message, field: e.field });
    console.error("site request failed", e);
    return say(500, { error: "failed" });
  }
}
