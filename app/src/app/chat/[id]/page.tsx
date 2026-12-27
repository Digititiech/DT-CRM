import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { requireFeature } from "@/lib/guard";
import { LiveRefresh } from "@/components/live-refresh";
import { ThreadView } from "@/app/(app)/inbox/[id]/page";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * A conversation on its own, without the app's menus: what the chat drawer on cards and customer
 * pages shows. Same rules as the inbox (who may see and reply).
 */
export default async function ChatPane({ params }: { params: Promise<{ id: string }> }) {
  await requireFeature("inbox");
  const { id } = await params;
  if (id === "none") {
    const t = await getTranslations("inbox");
    return <main className="flex h-screen items-center justify-center p-6 text-center text-sm text-muted">{t("noChatHere")}</main>;
  }
  return (
    <main className="h-screen overflow-hidden">
      <LiveRefresh />
      <ThreadView id={id} embed />
    </main>
  );
}
