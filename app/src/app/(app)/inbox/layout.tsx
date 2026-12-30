import { actorOf } from "@/lib/auth";
import { abilities, requireFeature } from "@/lib/guard";
import { listConversations } from "@/lib/inbox/service";
import { unreadTotals } from "@/lib/inbox/reads";
import { LiveRefresh } from "@/components/live-refresh";
import { ConversationList } from "./conversation-list";

/** Three panes from the design: list | conversation | customer (the last two come from the page). */
export default async function InboxLayout({ children }: { children: React.ReactNode }) {
  const user = await requireFeature("inbox");
  const actor = actorOf(user);
  // The newest threads, plus every unread one however old, so the number on the tab always has its rows.
  const [recent, waiting, unread] = await Promise.all([listConversations(actor), listConversations(actor, "unread"), unreadTotals(actor)]);
  const seen = new Set(recent.map((c) => c.contactId));
  const conversations = [...recent, ...waiting.filter((c) => !seen.has(c.contactId))];
  return (
    <div className="flex h-[calc(100vh-4rem-var(--strip,0px))] md:h-[calc(100vh-3.5rem)]">
      <LiveRefresh />
      <section aria-label="المحادثات" className="flex w-full shrink-0 flex-col border-e border-line bg-surface md:w-[340px]">
        <ConversationList items={conversations} unread={unread.messages} userId={user.id} showTeam={abilities(user).can("team_inbox")} />
      </section>
      <section className="min-w-0 md:flex md:flex-1">{children}</section>
    </div>
  );
}
