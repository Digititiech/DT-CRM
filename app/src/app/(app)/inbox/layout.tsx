import { getTranslations } from "next-intl/server";
import { actorOf, getSessionUser } from "@/lib/auth";
import { listConversations } from "@/lib/inbox/service";
import { LiveRefresh } from "@/components/live-refresh";
import { ConversationList } from "./conversation-list";

export default async function InboxLayout({ children }: { children: React.ReactNode }) {
  const user = (await getSessionUser())!;
  const t = await getTranslations("inbox");
  const conversations = await listConversations(actorOf(user));
  return (
    <div className="flex h-screen">
      <LiveRefresh />
      <section className="flex w-80 shrink-0 flex-col border-e border-line bg-surface">
        <h1 className="px-4 pt-3 font-semibold">{t("title")}</h1>
        <ConversationList items={conversations} userId={user.id} />
      </section>
      <section className="min-w-0 flex-1">{children}</section>
    </div>
  );
}
