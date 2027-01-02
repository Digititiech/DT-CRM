import { NextResponse, type NextRequest } from "next/server";
import { actorOf, getSessionUser } from "@/lib/auth";
import { emptyAttempt } from "@/lib/meta/discover";
import { finishSignIn, recordAttempt } from "@/lib/meta/links";
import { can } from "@/lib/permissions/features";
import { publicBase } from "@/lib/public-url";

/** Meta sends the company admin back here. The state cookie proves this browser started it, for this company. */
export async function GET(req: NextRequest) {
  const base = publicBase(req);
  const back = (r: string) => {
    const res = NextResponse.redirect(`${base}/settings/integrations/meta?r=${r}`);
    res.cookies.delete({ name: "meta_state", path: "/api/meta" });
    return res;
  };
  const u = await getSessionUser();
  if (!u?.companyId || u.role !== "admin" || !can(u, u.companyFeatures, "meta", "write") || u.companyIsDemo) return NextResponse.redirect(`${base}/`);
  const q = req.nextUrl.searchParams;
  const [state, company, module] = (req.cookies.get("meta_state")?.value ?? "").split(".");
  if (!state || q.get("state") !== state || company !== u.companyId) return back("expired");
  const code = q.get("code");
  const actor = actorOf(u as Parameters<typeof actorOf>[0]);
  if (!code) {
    await recordAttempt(actor, { ...emptyAttempt(module ?? null), outcome: "cancelled" });
    return back("refused");
  }
  try {
    const r = await finishSignIn(actor, code, `${base}/api/meta/callback`, module ?? null);
    return back(r.assets ? "signed_in" : "no_assets");
  } catch (e) {
    console.error("meta sign-in failed", e instanceof Error ? e.name : "error", e instanceof Error && e.name === "MetaError" ? e.message : "");
    return back("failed");
  }
}
