import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { driveAuthUrl } from "@/lib/google/drive";
import { publicBase } from "@/lib/public-url";

/** Sends the platform admin to Google's consent page. */
export async function GET(req: Request) {
  const base = publicBase(req);
  const u = await getSessionUser();
  if (u?.platformRole !== "admin") return NextResponse.redirect(`${base}/`);
  const state = randomBytes(24).toString("base64url");
  try {
    const res = NextResponse.redirect(await driveAuthUrl(`${base}/api/platform/google/callback`, state));
    res.cookies.set("gdrive_state", state, { httpOnly: true, secure: base.startsWith("https"), sameSite: "lax", path: "/api/platform/google", maxAge: 900 });
    return res;
  } catch {
    return NextResponse.redirect(`${base}/platform/settings?tab=integrations&drive=client`);
  }
}
