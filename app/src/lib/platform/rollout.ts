import { eq } from "drizzle-orm";
import type { Db, Tx } from "@/db/client";
import * as s from "@/db/schema";
import type { CompanyFeatures } from "@/lib/permissions/features";
import { getPlatformConfig } from "./config";

/**
 * New features are tried in the platform's own CRM before any subscriber can see them, whatever
 * the packages say (owner, 2026-12-28). Each stays there until the platform admin opens it in
 * Platform → Packages.
 */
export function released(features: CompanyFeatures, isOperator: boolean, rollout: { flows: "house" | "plans" }): CompanyFeatures {
  return rollout.flows === "house" && !isOperator ? { ...features, flows: false } : features;
}

/** The features a company really has now: its package and switches, minus what is still on trial. */
export async function featuresOf(db: Db | Tx, companyId: string): Promise<CompanyFeatures> {
  const [c] = await db.select({ features: s.company.features, isOperator: s.company.isOperator }).from(s.company).where(eq(s.company.id, companyId));
  return released((c?.features ?? {}) as CompanyFeatures, !!c?.isOperator, (await getPlatformConfig(db as Db)).rollout);
}
