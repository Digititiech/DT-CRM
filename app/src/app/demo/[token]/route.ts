import { NextResponse } from "next/server";
import { publicBase } from "@/lib/public-url";
import { makeSignature } from "better-auth/crypto";
import { auth } from "@/lib/auth";
import { visitorForToken } from "@/lib/platform/demo";

export const dynamic = "force-dynamic";
const HOURS = 8;

/**
 * The demo's visitor link: signs whoever holds it into the demo account (sample data only,
 * nothing leaves it) for a few hours. Off unless the platform admin turns it on.
 */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const userId = await visitorForToken(token);
  if (!userId) return NextResponse.redirect(new URL("/login?demo=off", publicBase(req)), 303);
  const ctx = await auth.$context;
  const session = await ctx.internalAdapter.createSession(userId, false, { expiresAt: new Date(Date.now() + HOURS * 3600e3) });
  if (!session) return NextResponse.redirect(new URL("/login", publicBase(req)), 303);
  const signature = await makeSignature(session.token, ctx.secret);
  const res = NextResponse.redirect(new URL("/", publicBase(req)), 303);
  const c = ctx.authCookies.sessionToken;
  res.cookies.set(c.name, `${session.token}.${signature}`, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: !!c.attributes.secure,
    maxAge: HOURS * 3600,
  });
  return res;
}
