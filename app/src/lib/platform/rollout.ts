import { eq } from "drizzle-orm";
import type { Db, Tx } from "@/db/client";
import * as s from "@/db/schema";
import type { CompanyFeatures } from "@/lib/permissions/features";
import { getPlatformConfig } from "./config";

/**
 * A new feature can be kept to the platform's own CRM, whatever the packages say. The platform admin
 * chooses in Platform → Packages; advanced automation is open by package (owner, 2026-12-28).
 */
export function released(features: CompanyFeatures, isOperator: boolean, rollout: { flows: "house" | "plans" }): CompanyFeatures {
  return rollout.flows === "house" && !isOperator ? { ...features, flows: false } : features;
}

/** The features a company really has now: its package and switches, minus what is still on trial. */
export async function featuresOf(db: Db | Tx, companyId: string): Promise<CompanyFeatures> {
  const [c] = await db.select({ features: s.company.features, isOperator: s.company.isOperator }).from(s.company).where(eq(s.company.id, companyId));
  return released((c?.features ?? {}) as CompanyFeatures, !!c?.isOperator, (await getPlatformConfig(db as Db)).rollout);
}
