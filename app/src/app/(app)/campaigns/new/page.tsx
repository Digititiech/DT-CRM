import { requireFeature } from "@/lib/guard";
import { BuilderPage } from "./builder-page";

/** A new campaign; ?ids= or ?filter= come from the customers page. */
export default async function NewCampaignPage({ searchParams }: { searchParams: Promise<{ ids?: string; filter?: string }> }) {
  await requireFeature("campaigns");
  const sp = await searchParams;
  const ids = (sp.ids ?? "").split(",").filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 5000);
  return <BuilderPage preset={ids.length ? { contactIds: ids } : sp.filter !== undefined ? { contactQuery: sp.filter } : null} />;
}
