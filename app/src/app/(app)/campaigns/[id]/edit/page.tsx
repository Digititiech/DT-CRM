import { requireFeature } from "@/lib/guard";
import { BuilderPage } from "../../new/builder-page";

/** Edit a saved draft campaign. */
export default async function EditCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  await requireFeature("campaigns");
  const { id } = await params;
  return <BuilderPage preset={null} draftId={id} />;
}
