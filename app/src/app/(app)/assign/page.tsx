import Link from "next/link";
import { redirect } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature } from "@/lib/guard";
import { assignmentQueue, userNames } from "@/lib/work/service";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { assignOwnerAction } from "../contacts/actions";

export default async function Assign() {
  const user = (await requireFeature("assignment", "write"));
  if (user.role === "agent") redirect("/");
  const a = actorOf(user);
  const t = await getTranslations("assign");
  const fmt = await getFormatter();
  const [queue, users] = await Promise.all([assignmentQueue(a), userNames(a)]);
  const active = users.filter((u) => u.active);
  return (
    <div className="space-y-4 p-8">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted">{t("help")}</p>
      {queue.length === 0 && <p className="rounded-lg border border-line bg-surface p-4 text-muted">{t("empty")}</p>}
      <ul className="space-y-2">
        {queue.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface p-3">
            <div>
              <Link href={`/contacts/${c.id}`} className="font-medium text-brand">{c.name ?? <bdi dir="ltr">+{c.phone}</bdi>}</Link>
              <div className="text-sm text-muted">
                {fmt.relativeTime(c.createdAt)} {c.source && `· ${t("source")}: ${c.source}`}
              </div>
            </div>
            <ActionForm action={assignOwnerAction.bind(null, c.id)} className="flex gap-2">
              <select name="owner" required defaultValue="" className={`${inputCls} !w-48`}>
                <option value="" disabled>{t("pick")}</option>
                {active.map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
              <button className={btnCls}>{t("assign")}</button>
            </ActionForm>
          </li>
        ))}
      </ul>
    </div>
  );
}
