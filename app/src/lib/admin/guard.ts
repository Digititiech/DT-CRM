import { getSessionUser, type SessionUser } from "@/lib/auth";

export async function requireAdmin(): Promise<SessionUser> {
  const u = await getSessionUser();
  if (!u || u.role !== "admin") throw new Error("forbidden");
  return u;
}
