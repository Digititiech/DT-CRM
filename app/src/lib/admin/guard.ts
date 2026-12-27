import { getSessionUser, type SessionUser } from "@/lib/auth";
import { can } from "@/lib/permissions/features";

/**
 * A company admin, and (when given) one whose permissions include that settings feature
 * with write: an admin limited by their own matrix is refused like an employee.
 */
export async function requireAdmin(feature?: string): Promise<SessionUser> {
  const u = await getSessionUser();
  if (!u || u.role !== "admin") throw new Error("forbidden");
  if (feature && !can(u, u.companyFeatures, feature, "write")) throw new Error("forbidden");
  return u;
}
