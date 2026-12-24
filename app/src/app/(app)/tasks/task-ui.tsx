"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Icon } from "@/components/icons";
import { avatarColors, initialOf } from "@/lib/ui/avatar";
import { deleteTaskAction, saveTaskAction, toggleTaskAction } from "./actions";

export type CardTask = {
  id: string;
  title: string;
  done: boolean;
  late: boolean;
  dueAt: string | null;
  doneAt: string | null;
  source: string;
  assigneeName: string;
  showAssignee: boolean;
  contactId: string | null;
  contactName: string | null;
  workItemId: string | null;
  workItemLabel: string | null;
  editHref: string | null;
};

export function TaskCard({ task, canWrite }: { task: CardTask; canWrite: boolean }) {
  const t = useTranslations("tasks");
  const fmt = useFormatter();
  const [pending, start] = useTransition();
  const [done, setDone] = useState(task.done);
  const toggle = () =>
    start(async () => {
      setDone(!done);
      const r = await toggleTaskAction(task.id, !done);
      if (!r.ok) setDone(done);
    });
  const due = task.dueAt ? new Date(task.dueAt) : null;
  return (
    <li className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${task.late ? "border-red-200 bg-[#FFFBFA]" : "border-line bg-surface"} ${done && !task.done ? "opacity-60" : ""}`}>
      <button
        role="checkbox"
        aria-checked={done}
        aria-label={`${done ? t("reopen") : t("markDone")}: ${task.title}`}
        disabled={!canWrite || pending}
        onClick={toggle}
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 ${done ? "border-brand bg-brand text-white" : "border-gray-300 hover:border-brand"}`}
      >
        {done && <Icon name="check" size={14} />}
      </button>
      <div className="min-w-0 flex-1">
        {task.editHref ? (
          <Link href={task.editHref} className={`block font-semibold text-foreground hover:text-brand ${done ? "line-through" : ""}`}>
            {task.title}
          </Link>
        ) : (
          <span className={`block font-semibold ${done ? "line-through" : ""}`}>{task.title}</span>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          {task.contactName && (task.contactId ? <Link href={`/contacts/${task.contactId}`} className="text-brand hover:underline">{task.contactName}</Link> : <span>{task.contactName}</span>)}
          {task.workItemLabel && task.workItemId && (
            <Link href={`/work/item/${task.workItemId}`} className="rounded-md bg-line-soft px-1.5 py-0.5 hover:bg-brand-soft">{task.workItemLabel}</Link>
          )}
          <span className="text-subtle">{t(`sources.${task.source}` as "sources.manual")}</span>
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {task.doneAt && task.done ? (
          <span className="text-xs text-subtle">{t("doneAt", { when: fmt.relativeTime(new Date(task.doneAt)) })}</span>
        ) : (
          due && (
            <span className={`flex items-center gap-1 text-xs font-medium ${task.late ? "text-red-700" : "text-gray-600"}`}>
              <Icon name="clock" size={13} />
              {task.late ? fmt.relativeTime(due) : fmt.dateTime(due, { weekday: "short", hour: "2-digit", minute: "2-digit" })}
            </span>
          )
        )}
        {task.showAssignee && (
          <span title={task.assigneeName} className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold" style={avatarColors(task.assigneeName)}>
            {initialOf(task.assigneeName)}
          </span>
        )}
      </div>
    </li>
  );
}

export type PanelTask = {
  id: string;
  title: string;
  notes: string | null;
  dueAt: string | null;
  remindMinutes: number | null;
  assigneeUserId: string;
  contactId: string | null;
  contactName: string | null;
  workItemId: string | null;
  canDelete: boolean;
};

/** "YYYY-MM-DDTHH:mm" in the browser's own time zone, for datetime-local. */
function localInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function TaskPanel({
  task,
  closeHref,
  meId,
  people,
  contacts,
  prefill,
}: {
  task: PanelTask | null;
  closeHref: string;
  meId: string;
  people: { id: string; name: string }[];
  contacts: { id: string; name: string }[];
  prefill: { contactId: string | null; contactName: string | null; workItemId: string | null };
}) {
  const t = useTranslations("tasks");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [due, setDue] = useState(localInput(task?.dueAt ?? null));
  const [contactId, setContactId] = useState(task?.contactId ?? prefill.contactId ?? "");
  const [contactText, setContactText] = useState(task?.contactName ?? prefill.contactName ?? "");

  function submit(fd: FormData) {
    setError(null);
    if (due) fd.set("dueAt", new Date(due).toISOString());
    else fd.delete("dueAt");
    if (!due) fd.delete("remindMinutes");
    fd.set("contactId", contactId);
    start(async () => {
      const r = await saveTaskAction(task?.id ?? null, fd);
      if (r.ok) router.push(closeHref);
      else setError(r.error);
    });
  }
  function remove() {
    if (!task || !confirm(t("confirmDelete"))) return;
    start(async () => {
      const r = await deleteTaskAction(task.id);
      if (r.ok) router.push(closeHref);
      else setError(r.error);
    });
  }
  const field = "h-10 w-full rounded-xl border border-line bg-surface px-3 outline-none focus:border-brand";
  return (
    <aside aria-label={task ? t("edit") : t("new")} className="fixed inset-0 z-50 flex flex-col bg-surface md:static md:z-auto md:w-[380px] md:shrink-0 md:border-s md:border-line">
      <form action={submit} className="flex h-full flex-col gap-4 overflow-y-auto p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{task ? t("edit") : t("new")}</h2>
          <Link href={closeHref} aria-label={t("cancel")} className="rounded-lg p-2 text-subtle hover:bg-background">
            <Icon name="close" size={16} />
          </Link>
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{t("failed")}: {error}</p>}
        <label className="space-y-1.5 text-sm">
          <span className="font-semibold">{t("fields.title")}</span>
          <input name="title" required maxLength={300} autoFocus defaultValue={task?.title} className={field} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="font-semibold">{t("fields.due")}</span>
          <input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} className={field} />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="font-semibold">{t("fields.remind")}</span>
          <select name="remindMinutes" disabled={!due} defaultValue={task?.remindMinutes ?? ""} className={`${field} disabled:opacity-50`}>
            <option value="">{t("remindNone")}</option>
            {[15, 30, 60].map((n) => (
              <option key={n} value={n}>{t("remindBefore", { n })}</option>
            ))}
            <option value={1440}>{t("remindDay")}</option>
          </select>
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="font-semibold">{t("fields.assignee")}</span>
          <select name="assigneeUserId" defaultValue={task?.assigneeUserId ?? meId} className={field}>
            {people.map((p) => (
              <option key={p.id} value={p.id}>{p.id === meId ? `${t("me")} (${p.name})` : p.name}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="font-semibold">{t("fields.contact")}</span>
          <input
            list="task-contacts"
            value={contactText}
            placeholder={t("pickContact")}
            onChange={(e) => {
              const v = e.target.value;
              setContactText(v);
              setContactId(contacts.find((c) => c.name === v)?.id ?? (v ? contactId : ""));
            }}
            className={field}
          />
          <datalist id="task-contacts">
            {contacts.map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>
        </label>
        {(task?.workItemId ?? prefill.workItemId) && <input type="hidden" name="workItemId" value={task?.workItemId ?? prefill.workItemId ?? ""} />}
        <label className="space-y-1.5 text-sm">
          <span className="font-semibold">{t("fields.notes")}</span>
          <textarea name="notes" rows={4} defaultValue={task?.notes ?? ""} className="w-full rounded-xl border border-line bg-surface px-3 py-2 outline-none focus:border-brand" />
        </label>
        <div className="mt-auto flex items-center gap-2 pt-2">
          <button disabled={pending} className="h-11 flex-1 rounded-xl bg-brand font-semibold text-brand-ink disabled:opacity-50">{t("save")}</button>
          {task?.canDelete && (
            <button type="button" disabled={pending} onClick={remove} className="h-11 rounded-xl border border-red-200 px-4 text-sm text-red-700 hover:bg-red-50">
              {t("delete")}
            </button>
          )}
        </div>
      </form>
    </aside>
  );
}
