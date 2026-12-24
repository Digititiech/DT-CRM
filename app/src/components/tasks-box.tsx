import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import type { Actor } from "@/db/client";
import { listTasks } from "@/lib/tasks/service";
import { Icon } from "@/components/icons";

/** Open tasks for one customer or request, with a link to add one there. */
export async function TasksBox({ actor, contactId, workItemId, canWrite }: { actor: Actor; contactId?: string; workItemId?: string; canWrite: boolean }) {
  const t = await getTranslations("tasks");
  const fmt = await getFormatter();
  const open = (await listTasks(actor, "team", "", { contactId, workItemId, limit: 20 })).filter((x) => x.status === "open");
  const qs = `${contactId ? `&contact=${contactId}` : ""}${workItemId ? `&workItem=${workItemId}` : ""}`;
  return (
    <section aria-labelledby="tasks-box" className="rounded-lg border border-line bg-surface p-4">
      <div className="mb-2 flex items-center justify-between">
        <h2 id="tasks-box" className="font-semibold">{t("title")}</h2>
        {canWrite && (
          <Link href={`/tasks?view=mine&new${qs}`} className="flex items-center gap-1 text-sm text-brand">
            <Icon name="plus" size={14} />
            {t("addFor")}
          </Link>
        )}
      </div>
      {open.length === 0 && <p className="text-sm text-muted">{t("empty")}</p>}
      <ul className="space-y-1.5 text-sm">
        {open.map((x) => (
          <li key={x.id} className="flex justify-between gap-2">
            <span>{x.title} <span className="text-subtle">· {x.assigneeName}</span></span>
            {x.dueAt && <span className={x.dueAt < new Date() ? "text-red-700" : "text-subtle"}>{fmt.dateTime(x.dueAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
