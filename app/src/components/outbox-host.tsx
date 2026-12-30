"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { outboxStore } from "@/lib/client/outbox";

/** Holds the tab's outbox, and says what is still going out (or failed) in a chat that is not the open one. */
export function OutboxHost() {
  const t = useTranslations("inbox.outbox");
  const path = usePathname();
  const items = useSyncExternalStore(outboxStore.subscribe, outboxStore.get, outboxStore.server);
  const away = path.startsWith("/inbox/") ? items.filter((x) => !path.includes(x.conversationId)) : items;
  const failed = away.filter((x) => x.state === "failed"), going = away.filter((x) => x.state !== "failed" && x.state !== "done");
  const show = failed.length ? failed : going;
  if (!show.length) return null;
  return (
    <Link
      href={`/inbox/${show[0].conversationId}`}
      role="status"
      className={`fixed bottom-20 start-4 z-40 rounded-full px-4 py-2.5 text-sm font-semibold shadow-lg md:bottom-4 md:start-24 ${failed.length ? "bg-red-700 text-white" : "bg-gray-900 text-white"}`}
    >
      {t(failed.length ? "awayFailed" : "awayGoing", { n: show.length })}
    </Link>
  );
}
