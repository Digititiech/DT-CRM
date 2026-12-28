import { getSessionUser } from "@/lib/auth";
import { isLang, searchDocs } from "@/lib/help";

export const dynamic = "force-dynamic";

/** What the help search looks through, fetched once when someone starts searching. */
export async function GET(req: Request) {
  const lang = new URL(req.url).searchParams.get("lang");
  const user = await getSessionUser().catch(() => null);
  return Response.json(searchDocs(isLang(lang) ? lang : "ar", !!user?.platformRole), { headers: { "cache-control": "private, max-age=300", vary: "cookie" } });
}
