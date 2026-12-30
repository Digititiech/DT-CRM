import { eq } from "drizzle-orm";
import type { Db, Tx } from "@/db/client";
import * as s from "@/db/schema";
import type { CompanyFeatures } from "@/lib/permissions/features";
import { getPlatformConfig } from "./config";
import { readPlatform } from "./kv";

export type Rollout = { flows: "house" | "plans"; meta: boolean };
/** What is open now. The Meta integration does not show anywhere until the operator has saved the platform's Meta app. */
export async function rolloutNow(db: Db): Promise<Rollout> {
  const [cfg, app] = await Promise.all([getPlatformConfig(db), readPlatform<{ appId?: string }>("meta_app", db)]);
  return { flows: cfg.rollout.flows, meta: !!app?.appId };
}

/**
 * A new feature can be kept to the platform's own CRM, whatever the packages say. The platform admin
 * chooses in Platform → Packages; advanced automation is open by package (owner, 2026-12-28).
 */
export function released(features: CompanyFeatures, isOperator: boolean, rollout: Rollout): CompanyFeatures {
  return { ...features, ...(rollout.flows === "house" && !isOperator ? { flows: false } : {}), ...(rollout.meta ? {} : { meta: false }) };
}

/** The features a company really has now: its package and switches, minus what is still on trial. */
export async function featuresOf(db: Db | Tx, companyId: string): Promise<CompanyFeatures> {
  const [c] = await db.select({ features: s.company.features, isOperator: s.company.isOperator }).from(s.company).where(eq(s.company.id, companyId));
  return released((c?.features ?? {}) as CompanyFeatures, !!c?.isOperator, await rolloutNow(db as Db));
}
