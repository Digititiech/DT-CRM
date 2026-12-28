import { NextResponse } from "next/server";
import { getSessionIds, getSessionUser } from "@/lib/auth";
import { publicBase } from "@/lib/public-url";
import { switchMyCompany } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Opens a page of one of my companies (alerts link here). Someone who isn't in that company stays where they are. */
export async function GET(req: Request, { params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await params;
  const to = new URL(req.url).searchParams.get("to") ?? "/";
  const base = publicBase(req);
  // Only this site's own pages.
  const url = new URL(/^\/(?![/\\])/.test(to) ? to : "/", base);
  const dest = url.origin === new URL(base).origin ? url : new URL("/", base);
  const ids = await getSessionIds();
  if (!ids) return NextResponse.redirect(new URL("/login", base), 303);
  const me = await getSessionUser();
  if (me?.companyId === companyId) return NextResponse.redirect(dest, 303);
  try {
    await switchMyCompany(ids.userId, ids.sessionId, companyId);
  } catch {
    return NextResponse.redirect(new URL("/", base), 303);
  }
  return NextResponse.redirect(dest, 303);
}
