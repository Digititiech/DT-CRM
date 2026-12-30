import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import { metaAppSecret } from "./app";

/** Meta's signed_request: base64url(signature).base64url(json), signed over the encoded json. Null when it is not genuine. */
export function readSignedRequest(raw: string, secret: string): { userId: string } | null {
  const [sig, payload, extra] = raw.split(".");
  if (!sig || !payload || extra !== undefined || !secret) return null;
  const got = Buffer.from(sig, "base64url"), want = createHmac("sha256", secret).update(payload).digest();
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { algorithm?: string; user_id?: unknown };
    if (String(p.algorithm ?? "HMAC-SHA256").toUpperCase() !== "HMAC-SHA256" || !/^\d{1,40}$/.test(String(p.user_id ?? ""))) return null;
    return { userId: String(p.user_id) };
  } catch {
    return null;
  }
}

/** Reads the callback's body, checks it, and stops every link that person made. Null: not from Meta. */
export async function personLeft(req: Request, why: "deauthorized" | "deletion_request", db: Db = getDb()) {
  const secret = await metaAppSecret(db);
  const raw = new URLSearchParams(await req.text()).get("signed_request");
  const who = secret && raw ? readSignedRequest(raw, secret) : null;
  if (!who) return null;
  const removed = (await db.execute<{ n: number }>(sql`SELECT app.meta_forget(${who.userId}, ${why}) AS n`)).rows[0].n;
  return { userId: who.userId, removed };
}

export async function recordDeletion(userId: string, removed: number, db: Db = getDb()) {
  const code = randomBytes(12).toString("hex");
  const hash = createHash("sha256").update(`${process.env.BETTER_AUTH_SECRET}:meta-person:${userId}`).digest("hex");
  await db.execute(sql`INSERT INTO meta_deletion (code, person_hash, links_removed) VALUES (${code}, ${hash}, ${removed})`);
  return code;
}

export async function deletionStatus(code: string, db: Db = getDb()) {
  if (!/^[0-9a-f]{24}$/.test(code)) return null;
  const r = (await db.execute<{ requested_at: Date; links_removed: number }>(sql`SELECT requested_at, links_removed FROM meta_deletion WHERE code = ${code}`)).rows[0];
  return r ? { at: new Date(r.requested_at), removed: r.links_removed } : null;
}
