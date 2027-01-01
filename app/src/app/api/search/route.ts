import { actorOf, getSessionUser } from "@/lib/auth";
import { can } from "@/lib/permissions/features";
import { GROUP_FEATURE, SEARCH_GROUPS, searchAll } from "@/lib/search";

export const dynamic = "force-dynamic";

/** The search box at the top of every page: only the groups this person's permissions open, only rows they may see. */
export async function GET(req: Request) {
  const u = await getSessionUser();
  if (!u?.companyId) return new Response("unauthorized", { status: 401 });
  const groups = SEARCH_GROUPS.filter((g) => can(u, u.companyFeatures, GROUP_FEATURE[g], "read"));
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return Response.json({ groups, results: await searchAll(actorOf(u), q, groups) }, { headers: { "Cache-Control": "no-store" } });
}
