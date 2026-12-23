import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, type Actor } from "@/db/client";
import * as schema from "@/db/schema";

export const auth = betterAuth({
  database: drizzleAdapter(getDb(), {
    provider: "pg",
    schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
  }),
  // Accounts are created by admins only; there is no public sign-up.
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 10 },
  session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
  user: {
    additionalFields: {
      role: { type: "string", input: false, defaultValue: "agent" },
      locale: { type: "string", input: false, defaultValue: "ar" },
      active: { type: "boolean", input: false, defaultValue: true },
    },
  },
  plugins: [nextCookies()],
});

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "manager" | "agent";
  locale: string;
};

export async function getSessionUser(): Promise<SessionUser | null> {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return null;
  const u = s.user as unknown as SessionUser & { active?: boolean };
  if (u.active === false) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role, locale: u.locale ?? "ar" };
}

export function actorOf(u: SessionUser): Actor {
  return { kind: "user", userId: u.id, role: u.role };
}

/** For pages: the signed-in user, or a redirect to sign-in (layouts and pages render in parallel). */
export async function requireUser(): Promise<SessionUser> {
  const u = await getSessionUser();
  if (!u) redirect("/login");
  return u;
}
