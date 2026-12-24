import { actorOf, getSessionUser } from "@/lib/auth";
import { withActor } from "@/db/client";
import { getCompanySettings } from "@/lib/settings/company";
import { loadFile } from "@/lib/files/store";

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

/** The signed-in user's company logo. */
export async function GET() {
  const user = await getSessionUser();
  if (!user?.companyId) return new Response("unauthorized", { status: 401 });
  const s = await withActor(actorOf(user), (tx) => getCompanySettings(tx));
  if (!s.company.logo) return new Response("not found", { status: 404 });
  const body = await loadFile(s.company.logo);
  return new Response(new Uint8Array(body), { headers: { "Content-Type": MIME[s.company.logo.split(".").pop() ?? ""] ?? "application/octet-stream", "Cache-Control": "private, max-age=300" } });
}
