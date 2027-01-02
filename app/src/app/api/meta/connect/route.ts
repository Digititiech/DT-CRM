import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { metaAppStatus, moduleAccess } from "@/lib/meta/app";
import { signInUrl } from "@/lib/meta/graph";
import { SOCIAL_MODULES, type SocialModule } from "@/lib/meta/links";
import { can } from "@/lib/permissions/features";
import { publicBase } from "@/lib/public-url";

/** Sends a company admin to Meta's official sign-in, with the permissions of one module. */
export async function GET(req: Request) {
  const base = publicBase(req);
  const back = (r: string) => NextResponse.redirect(`${base}/settings/integrations/meta?r=${r}`);
  const u = await getSessionUser();
  if (!u?.companyId || u.role !== "admin" || !can(u, u.companyFeatures, "meta", "write")) return NextResponse.redirect(`${base}/`);
  if (u.companyIsDemo) return back("demo");
  const m = new URL(req.url).searchParams.get("module") as SocialModule;
  if (!SOCIAL_MODULES.includes(m)) return back("failed");
  const app = await metaAppStatus();
  if (moduleAccess(app, m, u.companyId) !== "ready" || !app?.configs[m]) return back("waiting");
  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(await signInUrl(app.configs[m], `${base}/api/meta/callback`, state));
  // The company is remembered with the state: someone who switches company meanwhile must not link the asset to the other one.
  res.cookies.set("meta_state", `${state}.${u.companyId}.${m}`, { httpOnly: true, secure: base.startsWith("https"), sameSite: "lax", path: "/api/meta", maxAge: 900 });
  return res;
}
