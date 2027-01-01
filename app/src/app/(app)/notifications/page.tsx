import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { actorOf, getSessionUser, requireUser } from "@/lib/auth";
import { abilities } from "@/lib/guard";
import { QR_TYPES } from "@/lib/channels";
import { homeData } from "@/lib/home";
import { syncState } from "@/lib/inbox/sync";
import { myOpenCounts } from "@/lib/tasks/service";
import { formatPhone } from "@/lib/ui/phone";
import { nowMs } from "@/lib/ui/time";
import { listNotifications, markAllRead } from "@/lib/work/service";
import { getPushState, vapidKeys } from "@/lib/push/service";
import { LiveRefresh } from "@/components/live-refresh";
import { RefreshEvery } from "@/components/refresh-every";
import { PushSettings } from "./push-settings";

async function markRead() {
  "use server";
  const u = await getSessionUser();
  if (u) await markAllRead(actorOf(u));
  revalidatePath("/", "layout");
}

/** What needs the person now (read live from chats, tasks and numbers), then the alerts sent to them. */
export default async function Notifications() {
  const user = await requireUser();
  const ab = abilities(user);
  const actor = actorOf(user);
  const t = await getTranslations("notifications");
  const fmt = await getFormatter();
  const now = new Date(nowMs());
  const [rows, push, d, tasks] = await Promise.all([listNotifications(actor), getPushState(actor), homeData(actor, now, 20), ab.can("tasks") ? myOpenCounts(actor, now) : null]);
  const inbox = ab.can("inbox");
  const linked = d.numbers.filter((n) => (QR_TYPES as readonly string[]).includes(n.type));
  const trouble = linked.filter((n) => syncState(n, now) !== "ok");
  const hourAgo = now.getTime() - 3600e3;
  const tiles = [
    { show: inbox, label: t("unread"), value: d.stats.unread, warn: false, href: "/inbox?f=unread" },
    { show: inbox, label: t("late"), value: d.stats.unreadOld, warn: d.stats.unreadOld > 0, href: "/inbox?f=unread" },
    { show: !!tasks, label: t("lateTasks"), value: tasks?.late ?? 0, warn: (tasks?.late ?? 0) > 0, href: "/tasks" },
  ].filter((x) => x.show);
  return (
    <div className="max-w-3xl space-y-5 px-4 py-6 md:px-8">
      {inbox && <LiveRefresh />}
      <RefreshEvery seconds={60} />
      <h1 className="text-2xl font-semibold">{t("title")}</h1>

      {trouble.map((n) => (
        <p key={n.id} role="alert" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {t(syncState(n, now) === "late" ? "numberLate" : "numberDown", { label: n.label })}{" "}
          {ab.can("numbers", "write") && <Link href="/settings/numbers" className="font-semibold underline">{t("checkNumber")}</Link>}
        </p>
      ))}

      {tiles.length > 0 && (
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          {tiles.map((x) => (
            <Link key={x.label} href={x.href} className="flex flex-col gap-1 rounded-[14px] border border-line bg-surface p-3 text-foreground hover:border-brand/40 sm:p-4">
              <span className="text-xs text-gray-600 sm:text-[13px]">{x.label}</span>
              <span className={`text-2xl font-bold ${x.warn ? "text-amber-700" : ""}`}>{fmt.number(x.value)}</span>
            </Link>
          ))}
        </div>
      )}

      {inbox && (
        <section>
          <h2 className="mb-2 font-semibold">{t("waiting")}</h2>
          {d.waiting.length === 0 ? (
            <p className="rounded-[14px] border border-line bg-surface p-4 text-sm text-muted">{t(!linked.length ? "emptyNoNumber" : trouble.length === linked.length ? "emptyDown" : user.role === "agent" ? "emptyAgent" : "emptyWaiting")}</p>
          ) : (
            <ul className="divide-y divide-line-soft rounded-[14px] border border-line bg-surface">
              {d.waiting.map((w) => (
                <li key={w.id}>
                  <Link href={`/inbox/${w.id}`} className="flex items-center gap-3 px-4 py-3 text-foreground hover:bg-background">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-semibold">{w.contactName ?? <bdi dir="ltr">{formatPhone(w.contactPhone)}</bdi>}</span>
                      <span className="truncate text-[13px] text-gray-500">{w.preview ?? t("media")}</span>
                    </span>
                    {w.lastMessageAt && <span className={`shrink-0 rounded-lg px-2.5 py-1 text-xs ${w.lastMessageAt.getTime() < hourAgo ? "bg-amber-100 text-amber-800" : "bg-line-soft text-gray-600"}`}>{fmt.relativeTime(w.lastMessageAt, now)}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="font-semibold">{t("alerts")}</h2>
          {rows.some((n) => !n.readAt) && (
            <form action={markRead}>
              <button className="text-sm text-brand">{t("markRead")}</button>
            </form>
          )}
        </div>
        {rows.length === 0 ? (
          <p className="rounded-[14px] border border-line bg-surface p-4 text-sm text-muted">{t("empty")}</p>
        ) : (
          <ul className="divide-y divide-line rounded-[14px] border border-line bg-surface">
            {rows.map((n) => (
              <li key={n.id} className={`p-3 ${n.readAt ? "" : "bg-emerald-50/50"}`}>
                <Link href={n.link ?? "#"} className="block">
                  <div className="font-medium">{n.title}</div>
                  {n.body && <div className="text-sm text-muted">{n.body}</div>}
                  <div className="text-xs text-muted">{fmt.relativeTime(n.createdAt, now)}</div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <PushSettings publicKey={vapidKeys().publicKey} pref={push.pref} devices={push.devices.length} />
    </div>
  );
}
