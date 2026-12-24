import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { abilities, requireFeature } from "@/lib/guard";
import { TasksBox } from "@/components/tasks-box";
import { getWorkItem, userNames } from "@/lib/work/service";
import { ActionForm, btnCls, inputCls } from "@/components/action-form";
import { FieldInputs } from "@/components/fields/field-inputs";
import { reassignAction, restoreAction, saveItemAction, statusAction } from "../../actions";

export default async function Item({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = (await requireFeature("work"));
  const a = actorOf(user);
  const t = await getTranslations("work");
  const locale = await getLocale();
  const fmt = await getFormatter();
  const data = await getWorkItem(a, id);
  if (!data) notFound();
  const { item, type, contact, watchers, history } = data;
  const users = await userNames(a);
  const name = new Map(users.map((u) => [u.id, u.name]));
  const label = (ar: string, en: string) => (locale === "en" ? en : ar);
  const privileged = user.role !== "agent";

  return (
    <div className="grid gap-6 p-8 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <header>
          <div className="text-sm text-muted">
            {label(type.nameAr, type.nameEn)} #{item.ref}
          </div>
          <h1 className="text-2xl font-semibold">{item.title ?? contact.name ?? `+${contact.phone}`}</h1>
          <div className="text-muted">
            {t("customer")}: <Link href={`/contacts/${contact.id}`} className="text-brand">{contact.name ?? <bdi dir="ltr">+{contact.phone}</bdi>}</Link>
            {" · "}
            {t(`statuses.${item.status}`)}
            {item.statusReason && ` (${item.statusReason})`}
          </div>
          {item.archivedAt && (
            <ActionForm action={restoreAction.bind(null, id)} className="mt-2 flex items-center gap-3 rounded-md bg-amber-50 p-2 text-sm text-amber-800">
              <span>{t("archived")}</span>
              <button className="text-brand underline">{t("restore")}</button>
            </ActionForm>
          )}
        </header>

        {abilities(user).can("tasks") && <TasksBox actor={a} workItemId={id} contactId={contact.id} canWrite={abilities(user).can("tasks", "write")} />}

        <section className="rounded-lg border border-line bg-surface p-4">
          <ActionForm action={saveItemAction.bind(null, id)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-sm text-muted">{t("titleField")}</span>
                <input name="title" defaultValue={item.title ?? ""} className={inputCls} />
              </label>
              <label className="block space-y-1">
                <span className="text-sm text-muted">{t("stage")}</span>
                <select name="stage" defaultValue={item.stage} className={inputCls}>
                  {type.stages.map((st) => (
                    <option key={st.key} value={st.key}>{label(st.nameAr, st.nameEn)}</option>
                  ))}
                </select>
              </label>
            </div>
            <FieldInputs fields={type.fields} values={item.data as Record<string, unknown>} locale={locale} fileLink={(k, i) => `/api/files/work/${id}/${k}/${i}`} />
            <button className={btnCls}>{t("save")}</button>
          </ActionForm>
        </section>

        {history.length > 0 && (
          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="mb-3 font-semibold">{t("history")}</h2>
            <ul className="space-y-1 text-sm text-muted">
              {history.map((h) => (
                <li key={h.id}>
                  {fmt.dateTime(h.at, { dateStyle: "short", timeStyle: "short" })} · {h.actorUserId ? name.get(h.actorUserId) : "النظام"} · {h.action}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <aside className="space-y-6">
        {type.rules.statuses.length > 1 && (
          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="mb-3 font-semibold">{t("setStatus")}</h2>
            <ActionForm action={statusAction.bind(null, id)} className="space-y-2">
              <select name="status" defaultValue={item.status} className={inputCls}>
                {type.rules.statuses.map((st) => (
                  <option key={st} value={st}>{t(`statuses.${st}`)}</option>
                ))}
              </select>
              {type.rules.abandonedReasons && (
                <select name="reasonPick" defaultValue="" className={inputCls}>
                  <option value="">{t("abandonedReason")}…</option>
                  {type.rules.abandonedReasons.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              )}
              <input name="reason" placeholder={t("reason")} className={inputCls} />
              <button className={btnCls}>{t("save")}</button>
            </ActionForm>
          </section>
        )}
        <section className="rounded-lg border border-line bg-surface p-4">
          <h2 className="mb-3 font-semibold">{t("assignee")}</h2>
          {privileged ? (
            <ActionForm action={reassignAction.bind(null, id)} className="flex gap-2">
              <select name="assignee" defaultValue={item.assigneeUserId ?? ""} className={inputCls}>
                <option value="">—</option>
                {users.filter((u) => u.active).map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
              <button className={btnCls}>{t("save")}</button>
            </ActionForm>
          ) : (
            <p>{item.assigneeUserId ? name.get(item.assigneeUserId) : "—"}</p>
          )}
        </section>
        <section className="rounded-lg border border-line bg-surface p-4">
          <h2 className="mb-2 font-semibold">{t("watchers")}</h2>
          <p className="text-sm">{watchers.map((w) => name.get(w)).join("، ") || "—"}</p>
        </section>
      </aside>
    </div>
  );
}
