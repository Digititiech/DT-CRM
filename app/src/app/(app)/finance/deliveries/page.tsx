import { requireFeature } from "@/lib/guard";
import { DocList } from "../_ui/doc-list";

/** Delivery notes (made from an invoice's page). */
export default async function Page({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const user = await requireFeature("finance");
  return <DocList user={user} kind="delivery" sp={await searchParams} />;
}
