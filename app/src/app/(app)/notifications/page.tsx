import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { actorOf, getSessionUser, requireUser } from "@/lib/auth";
import { listNotifications, markAllRead } from "@/lib/work/service";
import { getPushState, vapidKeys } from "@/lib/push/service";
import { PushSettings } from "./push-settings";

async function markRead() {
  "use server";
  const u = await getSessionUser();
  if (u) await markAllRead(actorOf(u));
  revalidatePath("/", "layout");
}

export default async function Notifications() {
  const user = (await requireUser());
  const t = await getTranslations("notifications");
  const fmt = await getFormatter();
  const [rows, push] = await Promise.all([listNotifications(actorOf(user)), getPushState(actorOf(user))]);
  return (
    <div className="max-w-3xl space-y-4 px-4 py-6 md:px-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <form action={markRead}>
          <button className="text-sm text-brand">{t("markRead")}</button>
        </form>
      </div>
      <PushSettings publicKey={vapidKeys().publicKey} pref={push.pref} devices={push.devices.length} />
      {rows.length === 0 && <p className="text-muted">{t("empty")}</p>}
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
        {rows.map((n) => (
          <li key={n.id} className={`p-3 ${n.readAt ? "" : "bg-emerald-50/50"}`}>
            <Link href={n.link ?? "#"} className="block">
              <div className="font-medium">{n.title}</div>
              {n.body && <div className="text-sm text-muted">{n.body}</div>}
              <div className="text-xs text-muted">{fmt.relativeTime(n.createdAt)}</div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
