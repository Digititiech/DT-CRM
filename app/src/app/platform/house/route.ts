import { NextResponse } from "next/server";
import { publicBase } from "@/lib/public-url";
import { getSessionIds, getSessionUser } from "@/lib/auth";
import { canPlatform } from "@/lib/platform/staff";
import { ensureHouse, houseId } from "@/lib/platform/house";
import { getPlatformConfig } from "@/lib/platform/config";
import { switchCompany } from "@/lib/platform/companies";

export const dynamic = "force-dynamic";

/** Opens the platform's own CRM: created on the platform admin's first visit, then entered like any company (audited). */
export async function GET(req: Request) {
  const u = await getSessionUser();
  const ids = await getSessionIds();
  const to = (p: string) => NextResponse.redirect(new URL(p, publicBase(req)), 303);
  if (!u || !ids) return to("/login");
  const me = { id: u.loginId, platformRole: u.platformRole, platformPermissions: u.platformPermissions };
  if (!u.platformRole || !canPlatform(me, "companies.enter")) return to("/platform");
  let id = await houseId();
  if (!id) {
    if (u.platformRole !== "admin") return to("/platform");
    const cfg = await getPlatformConfig();
    id = (await ensureHouse(me, cfg.operator.legalNameAr || cfg.operator.legalNameEn || cfg.general.name)).id;
  }
  await switchCompany(me, ids.sessionId, id);
  return to("/");
}
