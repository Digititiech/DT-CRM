import { withActor } from "@/db/client";
import { actorOf } from "@/lib/auth";
import { requireFeature } from "@/lib/guard";
import { getCompanySettings } from "@/lib/settings/company";
import { getDesign } from "@/lib/finance/design";
import { serveImage } from "@/lib/finance/assets";

/** The company's current logo or stamp, for the design preview (signed-in staff only). */
export async function GET(_req: Request, { params }: { params: Promise<{ which: string }> }) {
  const a = actorOf(await requireFeature("finance"));
  const { which } = await params;
  const path = await withActor(a, async (tx) => (which === "stamp" ? (await getDesign(tx)).stamp : which === "logo" ? (await getCompanySettings(tx)).company.logo : null));
  return serveImage(path, "no-store");
}
