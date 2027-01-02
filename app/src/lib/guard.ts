/**
 * Permission guards. Pages call requireFeature (redirects home when not allowed);
 * server actions call assertFeature (throws). Data visibility itself is still
 * enforced by RLS; these decide which features a user may open or change.
 */
import { redirect } from "next/navigation";
import { requireUser, getSessionUser, type SessionUser } from "@/lib/auth";
import { can, hasExtra, type Level } from "@/lib/permissions/features";
import { canPlatform, type PlatformPerm } from "@/lib/platform/staff";

export type CompanyUser = SessionUser & { companyId: string };

/**
 * Every platform page guards itself: a layout is not a guard, since the browser can ask for the page alone.
 * Without the permission: back to the platform's first page, or out of the platform altogether.
 */
export async function requirePlatform(perm?: PlatformPerm): Promise<SessionUser> {
  const u = (await getSessionUser()) ?? redirect("/login");
  if (!u.platformRole) redirect("/?denied=platform");
  const me = { id: u.loginId, platformRole: u.platformRole, platformPermissions: u.platformPermissions };
  if (perm && !canPlatform(me, perm)) redirect(perm === "companies.view" ? "/?denied=platform" : "/platform");
  return u;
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
  if (u.role !== "admin") redirect("/?denied=settings");
  if (!can(u, u.companyFeatures, feature, "read")) redirect("/settings/users?denied=" + encodeURIComponent(feature));
  return u;
}
