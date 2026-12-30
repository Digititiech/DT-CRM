/**
 * Permission guards. Pages call requireFeature (redirects home when not allowed);
 * server actions call assertFeature (throws). Data visibility itself is still
 * enforced by RLS; these decide which features a user may open or change.
 */
import { redirect } from "next/navigation";
import { requireUser, getSessionUser, type SessionUser } from "@/lib/auth";
import { can, hasExtra, type Level } from "@/lib/permissions/features";

export type CompanyUser = SessionUser & { companyId: string };

/** Platform pages: whoever is signed in. The layout checks the role; this one only survives a session that has just ended. */
export async function requireSession(): Promise<SessionUser> {
  return (await getSessionUser()) ?? redirect("/login");
}

export async function requireFeature(feature: string, need: Exclude<Level, "hidden"> = "read"): Promise<CompanyUser> {
  const u = await requireUser();
  if (!can(u, u.companyFeatures, feature, need)) redirect("/?denied=" + encodeURIComponent(feature));
  return u;
}

export async function assertFeature(feature: string, need: Exclude<Level, "hidden"> = "write"): Promise<CompanyUser> {
  const u = await getSessionUser();
  if (!u || !u.companyId) throw new Error("unauthorized");
  if (!can(u, u.companyFeatures, feature, need)) throw new Error("forbidden");
  return u as CompanyUser;
}

export async function assertExtra(feature: string, extra: string): Promise<CompanyUser> {
  const u = await assertFeature(feature, "read");
  if (!hasExtra(u, u.companyFeatures, feature, extra)) throw new Error("forbidden");
  return u;
}

/** For templates: what the signed-in user may see and do. */
export function abilities(u: SessionUser) {
  const f = u.companyFeatures;
  return {
    can: (feature: string, need: Exclude<Level, "hidden"> = "read") => can(u, f, feature, need),
    extra: (feature: string, extra: string) => hasExtra(u, f, feature, extra),
  };
}

/** A settings page: company admins whose permissions include that feature; others go to the first settings page they may open. */
export async function requireSettings(feature: string): Promise<CompanyUser> {
  const u = await requireUser();
  if (u.role !== "admin") redirect("/");
  if (!can(u, u.companyFeatures, feature, "read")) redirect("/settings/users?denied=" + encodeURIComponent(feature));
  return u;
}
