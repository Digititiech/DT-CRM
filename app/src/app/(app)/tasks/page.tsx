import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { abilities, requireFeature } from "@/lib/guard";
import { groupOf, listTasks, type TaskGroup, type TaskView } from "@/lib/tasks/service";
import { getContact, listContacts, userNames } from "@/lib/work/service";
import { Icon } from "@/components/icons";
import { TaskCard, TaskPanel, type PanelTask } from "./task-ui";

const VIEWS: TaskView[] = ["mine", "created", "team", "done"];
const GROUPS: TaskGroup[] = ["late", "today", "upcoming", "someday"];

/** Tasks page from the approved design: views, groups by due day, side panel to add or edit. */
export default async function TasksPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await requireFeature("tasks");
  const actor = actorOf(user);
  const a = abilities(user);
  const t = await getTranslations("tasks");
  const canTeam = user.role !== "agent" || a.extra("tasks", "team");
  const views = VIEWS.filter((v) => v !== "team" || canTeam);
  const view = (views.includes(sp.view as TaskView) ? sp.view : "mine") as TaskView;
  const q = sp.q ?? "";
  const canWrite = a.can("tasks", "write");
  const [tasks, mineCount, people, contacts] = await Promise.all([
    listTasks(actor, view, q),
    view === "mine" ? null : listTasks(actor, "mine", "", { limit: 300 }),
    userNames(actor),
    canWrite ? listContacts(actor, "", 200) : [],
  ]);
  const mineTotal = (mineCount ?? tasks).length;
  const now = new Date();
  const editing = sp.edit ? tasks.find((x) => x.id === sp.edit) : undefined;
  const panelOpen = canWrite && (sp.new !== undefined || !!editing);
  const prefillContact = sp.contact ? (contacts.find((c) => c.id === sp.contact) ?? (await getContact(actor, sp.contact))?.contact) : undefined;
  const panelTask: PanelTask | null = editing
    ? {
        id: editing.id,
        title: editing.title,
        notes: editing.notes,
        dueAt: editing.dueAt?.toISOString() ?? null,
        remindMinutes: editing.remindMinutes,
        assigneeUserId: editing.assigneeUserId,
        contactId: editing.contactId,
        contactName: editing.contactName,
        workItemId: editing.workItemId,
        canDelete: editing.createdByUserId === user.id || user.role !== "agent",
      }
    : null;
  const href = (v: TaskView, extra = "") => `/tasks?view=${v}${q ? `&q=${encodeURIComponent(q)}` : ""}${extra}`;
  const grouped = view === "done" ? null : GROUPS.map((g) => ({ g, items: tasks.filter((x) => groupOf(x.dueAt, now) === g) })).filter((x) => x.items.length);
  const cardOf = (x: (typeof tasks)[number]) => ({
    id: x.id,
    title: x.title,
    done: x.status === "done",
    late: x.status === "open" && groupOf(x.dueAt, now) === "late",
    dueAt: x.dueAt?.toISOString() ?? null,
    doneAt: x.doneAt?.toISOString() ?? null,
    source: x.source,
    assigneeName: x.assigneeName,
    showAssignee: view !== "mine",
    contactId: x.contactId,
    contactName: x.contactName ?? (x.contactPhone ? `+${x.contactPhone}` : null),
    workItemId: x.workItemId,
    workItemLabel: x.workItemRef ? `${x.workItemType ?? ""} #${x.workItemRef}` : null,
    editHref: canWrite ? href(view, `&edit=${x.id}`) : null,
  });

  return (
    <div className="flex min-h-screen">
      <div className="min-w-0 flex-1 px-4 py-6 md:px-8">
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <h1 className="flex-1 text-2xl font-bold">{t("title")}</h1>
          <form className="flex h-10 w-full items-center gap-2 rounded-xl border border-line bg-surface px-3 text-subtle sm:w-72">
            <input type="hidden" name="view" value={view} />
            <Icon name="search" size={16} />
            <label className="sr-only" htmlFor="task-q">{t("search")}</label>
            <input id="task-q" name="q" defaultValue={q} placeholder={t("search")} className="flex-1 bg-transparent text-foreground outline-none" />
          </form>
          {canWrite && (
            <Link href={href(view, "&new")} className="flex h-10 items-center gap-1.5 rounded-xl bg-brand px-4 font-semibold text-brand-ink">
              <Icon name="plus" size={18} />
              {t("new")}
            </Link>
          )}
        </div>
        <nav aria-label={t("title")} className="mb-5 flex gap-1 overflow-x-auto border-b border-line">
          {views.map((v) => (
            <Link
              key={v}
              href={href(v)}
              aria-current={v === view ? "page" : undefined}
              className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm ${v === view ? "border-brand font-semibold text-brand" : "border-transparent text-muted hover:text-foreground"}`}
            >
              {t(`views.${v}`)}
              {v === "mine" && mineTotal > 0 && <span className="rounded-full bg-brand-soft px-1.5 text-xs font-bold text-brand-dark">{mineTotal}</span>}
            </Link>
          ))}
        </nav>

        {tasks.length === 0 && <p className="rounded-xl border border-dashed border-line p-8 text-center text-muted">{view === "done" ? t("emptyDone") : t("empty")}</p>}

        {grouped?.map(({ g, items }) => (
          <section key={g} aria-labelledby={`g-${g}`} className="mb-6">
            <h2 id={`g-${g}`} className={`mb-2 flex items-center gap-2 text-sm font-bold ${g === "late" ? "text-red-700" : ""}`}>
              {t(`groups.${g}`)}
              <span className={`rounded-full px-2 text-xs ${g === "late" ? "bg-red-100" : "bg-line-soft"}`}>{items.length}</span>
            </h2>
            <ul className="space-y-2">
              {items.map((x) => (
                <TaskCard key={x.id} task={cardOf(x)} canWrite={canWrite} />
              ))}
            </ul>
          </section>
        ))}
        {view === "done" && (
          <ul className="space-y-2">
            {tasks.map((x) => (
              <TaskCard key={x.id} task={cardOf(x)} canWrite={canWrite} />
            ))}
          </ul>
        )}
      </div>

      {panelOpen && (
        <TaskPanel
          task={panelTask}
          closeHref={href(view)}
          meId={user.id}
          people={people.filter((p) => p.active || p.id === panelTask?.assigneeUserId).map((p) => ({ id: p.id, name: p.name }))}
          contacts={contacts.map((c) => ({ id: c.id, name: c.name ?? `+${c.phone}` }))}
          prefill={{ contactId: prefillContact?.id ?? null, contactName: prefillContact?.name ?? null, workItemId: sp.workItem ?? null }}
        />
      )}
    </div>
  );
}
