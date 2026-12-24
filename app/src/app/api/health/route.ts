import { getPool } from "@/db/client";

export const dynamic = "force-dynamic";

/** Liveness for monitoring and deploy checks: app up, database reachable, which commit runs. */
export async function GET() {
  let db = false;
  try {
    await getPool().query("SELECT 1");
    db = true;
  } catch {}
  return Response.json({ ok: db, db, version: process.env.APP_VERSION ?? "dev" }, { status: db ? 200 : 503, headers: { "cache-control": "no-store" } });
}
