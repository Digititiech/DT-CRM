import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { openapi } from "@/lib/platform-api/openapi";
import { getPlatformConfig } from "@/lib/platform/config";
import { publicBase } from "@/lib/public-url";

/** The same description the API serves, as a download for the platform admin. */
export async function GET(req: Request) {
  const u = await getSessionUser();
  if (u?.platformRole !== "admin") return new NextResponse(null, { status: 404 });
  const doc = openapi(`${publicBase(req)}/api/platform/v1`, (await getPlatformConfig()).general.name);
  return new NextResponse(JSON.stringify(doc, null, 2), { headers: { "content-type": "application/json", "content-disposition": 'attachment; filename="platform-openapi.json"', "cache-control": "no-store" } });
}
