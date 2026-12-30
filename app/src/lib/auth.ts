import { cache } from "react";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { loadSessionUser, type SessionUser } from "@/lib/session";

export { loadSessionUser, actorOf, type SessionUser } from "@/lib/session";
import * as schema from "@/db/schema";

export const auth = betterAuth({
  database: drizzleAdapter(getDb(), {
    provider: "pg",
    schema: { user: schema.loginUser, session: schema.session, account: schema.account, verification: schema.verification, twoFactor: schema.twoFactor },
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
  // Two-step sign-in with an authenticator app; turned on per account (platform accounts are urged to).
  plugins: [twoFactor({ issuer: "DT-CRM" }), nextCookies()],
});

/** The raw ids of the current sign-in (for actions that change the session itself). */
export async function getSessionIds(): Promise<{ userId: string; sessionId: string } | null> {
  const s = await auth.api.getSession({ headers: await headers() });
  return s ? { userId: s.user.id, sessionId: s.session.id } : null;
}

/** Once per page: the layout, the page and the texts all ask for it. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return null;
  return loadSessionUser(s.user.id, s.session.id);
});

/** For pages: the signed-in user inside a company, or a redirect (sign-in, or the platform page). */
export async function requireUser(): Promise<SessionUser & { companyId: string }> {
  const u = await getSessionUser();
  if (!u) redirect("/login");
  if (!u.companyId) redirect(u.platformRole ? "/platform" : u.companyBlocked ? "/unavailable" : "/login");
  return u as SessionUser & { companyId: string };
}
