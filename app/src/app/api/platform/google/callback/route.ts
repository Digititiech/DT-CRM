import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { finishDriveConnect } from "@/lib/google/drive";
import { publicBase } from "@/lib/public-url";

/** Google sends the admin back here. The state cookie proves this browser started it. */
export async function GET(req: NextRequest) {
  const base = publicBase(req);
  const back = (r: string) => {
    const res = NextResponse.redirect(`${base}/platform/settings?tab=integrations&drive=${r}`);
    res.cookies.delete({ name: "gdrive_state", path: "/api/platform/google" });
    return res;
  };
  const u = await getSessionUser();
  if (u?.platformRole !== "admin") return NextResponse.redirect(`${base}/`);
  const q = req.nextUrl.searchParams;
  const state = req.cookies.get("gdrive_state")?.value;
  if (!state || q.get("state") !== state) return back("expired");
  const code = q.get("code");
  if (!code) return back("refused");
  try {
    await finishDriveConnect(code, `${base}/api/platform/google/callback`);
    return back("connected");
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    console.error("google drive connect failed", m);
    return back(m.includes("permission_missing") ? "permission" : "failed");
  }
}
