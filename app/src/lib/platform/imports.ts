/**
 * GoHighLevel imports run on the server by the worker, started from the platform
 * page. The Private Integration Token is typed into the page by the platform
 * admin, stored encrypted (AES-256-GCM, key derived from BETTER_AUTH_SECRET) and
 * wiped as soon as the job ends, whatever the outcome.
 */
import { seal, unseal } from "@/lib/crypto/seal";
import { and, desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getDb, type Db } from "@/db/client";
import * as s from "@/db/schema";
import { GhlClient } from "@/import/ghl-client";
import { importContacts, importDocuments, importMessages, importOpportunities, importUsers, loadFieldNames, loadLocation } from "@/import/ghl-import";
import type { PlatformUser } from "./companies";
import { canPlatform } from "./staff";

export const IMPORT_STEPS = ["users", "contacts", "opportunities", "messages", "documents"] as const;
export type ImportStep = (typeof IMPORT_STEPS)[number];

export const sealToken = (token: string) => seal(token, "ghl-import");
export const openToken = (sealed: string) => unseal(sealed, "ghl-import");

const mask = (s: string) => s.replace(/Bearer\s+\S+/g, "Bearer ***").replace(/pit-[A-Za-z0-9-]+/g, "pit-***");

export async function startImport(
  by: PlatformUser,
  v: { companyId: string; locationId: string; locationName?: string | null; token: string; steps: string[]; since?: string | null },
  db: Db = getDb(),
) {
  if (!canPlatform(by, "import")) throw new Error("forbidden");
  const token = v.token.trim();
  const locationId = v.locationId.trim();
  if (token.length < 20) throw new Error("token looks wrong");
  if (!/^[A-Za-z0-9]{10,40}$/.test(locationId)) throw new Error("location id looks wrong");
  const steps = IMPORT_STEPS.filter((x) => v.steps.includes(x));
  if (!steps.length) throw new Error("choose at least one step");
  if (v.since && !/^\d{4}-\d{2}-\d{2}$/.test(v.since)) throw new Error("bad date");
  const [c] = await db.select({ id: s.company.id }).from(s.company).where(eq(s.company.id, v.companyId));
  if (!c) throw new Error("company not found");
  const [busy] = await db
    .select({ id: s.importJob.id })
    .from(s.importJob)
    .where(and(eq(s.importJob.companyId, v.companyId), eq(s.importJob.locationId, locationId), sql`${s.importJob.status} in ('queued','running')`));
  if (busy) throw new Error("an import is already running for this location");
  const [job] = await db
    .insert(s.importJob)
    .values({ companyId: v.companyId, createdByUserId: by.id, steps, since: v.since || null, locationId, locationName: v.locationName?.trim().slice(0, 120) || null, tokenEnc: sealToken(token) })
    .returning({ id: s.importJob.id });
  return job.id;
}

export async function listImports(by: PlatformUser, companyId: string, db: Db = getDb()) {
  if (!by.platformRole) throw new Error("forbidden");
  return db
    .select({
      id: s.importJob.id,
      status: s.importJob.status,
      locationId: s.importJob.locationId,
      locationName: s.importJob.locationName,
      steps: s.importJob.steps,
      since: s.importJob.since,
      log: s.importJob.log,
      report: s.importJob.report,
      error: s.importJob.error,
      createdAt: s.importJob.createdAt,
      startedAt: s.importJob.startedAt,
      finishedAt: s.importJob.finishedAt,
    })
    .from(s.importJob)
    .where(eq(s.importJob.companyId, companyId))
    .orderBy(desc(s.importJob.createdAt))
    .limit(30);
}

type ClientFactory = (token: string, locationId: string) => GhlClient;

/**
 * Worker: run the oldest queued import, if any. Returns the job id it ran.
 * Imports write as the restricted app role inside the job's company (RLS keeps
 * every row there), through a pool of their own.
 */
export async function runNextImport(opts: { db?: Db; databaseUrl?: string; client?: ClientFactory } = {}) {
  const db = opts.db ?? getDb();
  const claimed = await db.execute<{ id: string }>(sql`
    UPDATE import_job SET status = 'running', started_at = now()
    WHERE id = (SELECT id FROM import_job WHERE status = 'queued' ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
    RETURNING id`);
  const id = claimed.rows[0]?.id;
  if (!id) return null;
  const [job] = await db.select().from(s.importJob).where(eq(s.importJob.id, id));
  let buffer = job.log;
  let lastFlush = 0;
  const flush = async (force = false) => {
    if (!force && Date.now() - lastFlush < 3000) return;
    lastFlush = Date.now();
    await db.update(s.importJob).set({ log: buffer.slice(-20000) }).where(eq(s.importJob.id, id));
  };
  const log = (m: string) => {
    buffer += `[${new Date().toISOString().slice(11, 19)}] ${mask(m)}\n`;
    void flush();
  };
  const url = opts.databaseUrl ?? process.env.DATABASE_URL;
  const pool = new Pool({ connectionString: url, max: 4, options: `-c app.role=system -c app.company_id=${job.companyId}` });
  try {
    if (!job.tokenEnc) throw new Error("token missing");
    const token = openToken(job.tokenEnc);
    const ghl = (opts.client ?? ((t, l) => new GhlClient(t, l)))(token, job.locationId);
    const idb = drizzle(pool, { schema: s }) as unknown as Db;
    const steps = job.steps as ImportStep[];
    const report: Record<string, unknown> = {};
    const t0 = Date.now();
    const needsFields = steps.includes("contacts") || steps.includes("opportunities");
    const fieldNames = needsFields ? await loadFieldNames(ghl) : new Map<string, string>();
    if (needsFields) log(`custom fields: ${fieldNames.size}`);
    const loc = await loadLocation(ghl, job.locationName, log);
    log(`location: ${loc.name}`);
    await db.update(s.importJob).set({ locationName: loc.name }).where(eq(s.importJob.id, id));
    // The first client's workflows and customer fields, only for a location that runs those pipelines.
    if (needsFields && loc.known) await (await import("@/db/seed-defaults")).seedDefaults(pool, job.companyId, "ghl");
    if (steps.includes("users")) report.users = await importUsers(idb, ghl, log);
    if (steps.includes("contacts")) report.contacts = await importContacts(idb, ghl, fieldNames, log, loc);
    if (steps.includes("opportunities")) report.opportunities = await importOpportunities(idb, ghl, fieldNames, log, undefined, loc);
    if (steps.includes("messages")) report.messages = await importMessages(idb, ghl, log, { since: job.since ?? undefined });
    if (steps.includes("documents")) report.documents = await importDocuments(idb, ghl, log);
    log(`done in ${Math.round((Date.now() - t0) / 1000)}s`);
    await db
      .update(s.importJob)
      .set({ status: "done", report, log: buffer.slice(-20000), tokenEnc: null, finishedAt: new Date() })
      .where(eq(s.importJob.id, id));
  } catch (e) {
    const msg = mask(e instanceof Error ? e.message : String(e)).slice(0, 2000);
    buffer += `[error] ${msg}\n`;
    await db
      .update(s.importJob)
      .set({ status: "failed", error: msg, log: buffer.slice(-20000), tokenEnc: null, finishedAt: new Date() })
      .where(eq(s.importJob.id, id));
  } finally {
    await pool.end();
  }
  return id;
}

/**
 * Worker start-up: a job cut off by a restart (e.g. an update) goes back in the
 * queue. The import is idempotent, so running it again picks up where it was.
 */
export async function requeueInterruptedImports(db: Db = getDb()) {
  const r = await db
    .update(s.importJob)
    .set({ status: "queued", log: sql`${s.importJob.log} || ${"[restart] resumed after a restart\n"}` })
    .where(and(eq(s.importJob.status, "running"), sql`${s.importJob.tokenEnc} is not null`))
    .returning({ id: s.importJob.id });
  return r.length;
}
