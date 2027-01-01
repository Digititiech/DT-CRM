import { getCurrency, getDates } from "@/lib/dates-server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { abilities, requireFeature } from "@/lib/guard";
import { TasksBox } from "@/components/tasks-box";
import { FinanceBox } from "@/components/finance-box";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { getWorkItem, userNames } from "@/lib/work/service";
import { CardOrigin } from "../../card-origin";
import { listNotes } from "@/lib/work/notes";
import type { FieldDef } from "@/lib/work/defaults";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { FieldInputs, fieldText } from "@/components/fields/field-inputs";
import { avatarColors, initialOf } from "@/lib/ui/avatar";
import { formatPhone } from "@/lib/ui/phone";
import { noteAction, reassignAction, restoreAction, saveItemAction } from "../../actions";
import { CloseButtons, StageStepper } from "./item-ui";
import { deleteWorkItemConfirmed } from "../../../delete-actions";
import { ConfirmDelete } from "@/components/confirm-delete";
import { ConvertProspect } from "./convert-prospect";

const STATUS_STYLE: Record<string, string> = { won: "bg-green-100 text-green-800", lost: "bg-red-100 text-red-800", abandoned: "bg-gray-100 text-gray-700" };

/** Request (ticket) page from the approved design. */
export default async function Item({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireFeature("work");
  const ab = abilities(user);
  const a = actorOf(user);
  const t = await getTranslations("work.item");
  const tf = await getTranslations("finance");
  const tw = await getTranslations("work");
  const locale = await getLocale();
  const currency = await getCurrency();
  const dt = await getDates();
  const data = await getWorkItem(a, id);
  if (!data) notFound();
  const { item, type, contact, watchers, history } = data;
  const tab = sp.tab === "tasks" || sp.tab === "chat" || (sp.tab === "money" && ab.can("finance")) ? sp.tab : "activity";
  const [users, notes, conv] = await Promise.all([
    userNames(a),
    listNotes(a, id),
    withActor(a, (tx) => tx.select({ id: s.conversation.id }).from(s.conversation).where(and(eq(s.conversation.contactId, contact.id))).limit(1)),
  ]);
  const name = new Map(users.map((u) => [u.id, u.name]));
  const label = (ar: string, en: string) => (locale === "en" ? en : ar);
  const privileged = user.role !== "agent";
  const canWrite = ab.can("work", "write");
  const canClose = ab.extra("work", "close") || privileged;
  const fields = type.fields as FieldDef[];
  const d = item.data as Record<string, unknown>;
  const fileFields = fields.filter((f) => f.type === "file");
  const shown = fields.filter((f) => f.type !== "file" && d[f.key] !== undefined && d[f.key] !== null && d[f.key] !== "");
  const editing = sp.edit === "1";
  const title = item.title || contact.name || formatPhone(contact.phone);
  const activity = [
    ...notes.map((n) => ({ at: n.createdAt, kind: "note" as const, who: n.userId ? (name.get(n.userId) ?? "") : "", text: n.body })),
    ...history.map((h) => ({ at: h.at, kind: "event" as const, who: h.actorUserId ? (name.get(h.actorUserId) ?? "") : "", text: t.has(`audit.${h.action}`) ? t(`audit.${h.action}` as "audit.created") : h.action })),
  ].sort((x, y) => y.at.getTime() - x.at.getTime());
  const card = "rounded-[14px] border border-line bg-surface";
  const tabHref = (x: string) => `/work/item/${id}${x === "activity" ? "" : `?tab=${x}`}`;

  return (
    <div className="flex min-w-0 flex-col">
      <header className="flex flex-col gap-3 border-b border-line bg-surface px-4 py-[18px] md:px-7">
        <nav aria-label="breadcrumb" className="flex items-center gap-2 text-[13px] text-gray-600">
          <Link href={`/work?type=${type.key}`}>{label(type.nameAr, type.nameEn)}</Link>
          <span aria-hidden>›</span>
          <span dir="ltr">#{item.ref}</span>
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="flex-1 text-[22px] font-bold">{title}</h1>
          {item.status !== "open" && (
            <span className={`rounded-[10px] px-3 py-1 text-[13px] font-semibold ${STATUS_STYLE[item.status] ?? ""}`}>
              {t("closedAs", { status: tw(`statuses.${item.status}`) })}
              {item.statusReason && ` · ${item.statusReason}`}
            </span>
          )}
          {canClose && type.rules.statuses.length > 1 && (
            <CloseButtons id={id} statuses={type.rules.statuses} abandonedReasons={type.rules.abandonedReasons ?? []} lostReasons={type.rules.lostReasons ?? []} lostNeedsReason={!!type.rules.lostNeedsReason} status={item.status} />
          )}
          {user.role === "admin" && <ConfirmDelete variant="icon" action={deleteWorkItemConfirmed.bind(null, id)} title={t("deleteTitle", { title })} body={t("deleteBody")} redirectTo={`/work?type=${type.key}`} />}
        </div>
        <StageStepper id={id} stages={type.stages.map((st) => ({ key: st.key, name: label(st.nameAr, st.nameEn) }))} current={item.stage} canMove={canWrite && item.status === "open"} />
        {type.key === "platform_prospect" && user.platformRole === "admin" && item.status === "open" && (
          await (async () => {
            const { getPlans, PLAN_KEYS } = await import("@/lib/platform/plans");
            const { getPlatformConfig } = await import("@/lib/platform/config");
            const [plans, cfg] = await Promise.all([getPlans(), getPlatformConfig()]);
            const cu = contact.custom as Record<string, unknown>;
            return (
              <ConvertProspect
                id={id}
                name={String(cu.company_name || item.title || contact.name || "")}
                ownerName={contact.name ?? ""}
                ownerEmail={contact.email ?? ""}
                plans={PLAN_KEYS.map((k) => ({ key: k, name: locale === "en" ? plans[k].nameEn : plans[k].nameAr }))}
                plan={typeof d.plan_interest === "string" && d.plan_interest ? d.plan_interest : cfg.newCompany.plan}
                trialDays={cfg.newCompany.trialDays}
              />
            );
          })()
        )}
        {typeof d.tenant_id === "string" && user.platformRole && (
          <a href={`/platform/companies/${d.tenant_id}`} className="self-start rounded-[10px] border border-line px-3 py-2 text-sm font-semibold text-brand">{t("openTenant")}</a>
        )}
        {item.archivedAt && (
          <ActionForm action={restoreAction.bind(null, id)} className="flex items-center gap-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <span>{t("archived")}</span>
            <button className="font-semibold underline">{t("restore")}</button>
          </ActionForm>
        )}
      </header>

      <div className="flex flex-wrap items-start gap-4 px-4 py-5 md:px-7">
        <section className="flex min-w-0 flex-[2_1_360px] flex-col gap-4">
          <div className={`${card} flex flex-col gap-3 px-[18px] py-4`}>
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold">{t("fields")}</h2>
              {canWrite && !editing && <Link href={`/work/item/${id}?edit=1`} className="text-[13px]">{t("edit")}</Link>}
            </div>
            <dl className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs text-gray-500">{t("customer")}</dt>
                <dd className="font-medium"><Link href={`/contacts/${contact.id}`}>{contact.name ?? formatPhone(contact.phone)}</Link></dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs text-gray-500">{t("assignee")}</dt>
                <dd className="flex items-center gap-1.5 font-medium">
                  {item.assigneeUserId ? (
                    <>
                      <span className="flex h-6 w-6 items-center justify-center rounded-full text-[11px]" style={avatarColors(name.get(item.assigneeUserId) ?? "")}>{initialOf(name.get(item.assigneeUserId))}</span>
                      {name.get(item.assigneeUserId)}
                    </>
                  ) : item.formerAssigneeName ? <span className="text-subtle">{t("formerStaff", { name: item.formerAssigneeName })}</span> : "—"}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs text-gray-500">{t("created")}</dt>
                <dd className="font-medium">{dt.day(item.createdAt)}</dd>
              </div>
              <CardOrigin item={item} names={name} form={data.formName} dt="text-xs text-gray-500" />
              {watchers.length > 0 && (
                <div className="flex flex-col gap-0.5">
                  <dt className="text-xs text-gray-500">{t("watchers")}</dt>
                  <dd className="font-medium">{watchers.map((w) => name.get(w)).filter(Boolean).join("، ")}</dd>
                </div>
              )}
              {!editing &&
                shown.map((f) => (
                  <div key={f.key} className="flex flex-col gap-0.5">
                    <dt className="text-xs text-gray-500">{label(f.labelAr, f.labelEn)}</dt>
                    <dd className="break-words font-medium">{fieldText(f, d[f.key], locale, dt.format, currency) || String(d[f.key])}</dd>
                  </div>
                ))}
            </dl>
            {editing && (
              <ActionForm action={saveItemAction.bind(null, id)} className="space-y-3 border-t border-line-soft pt-3">
                <label className="block space-y-1">
                  <span className="text-sm text-muted">{tw("titleField")}</span>
                  <input name="title" defaultValue={item.title ?? ""} className={inputCls} />
                </label>
                <FieldInputs fields={fields} values={d} locale={locale} fileLink={(k, i) => `/api/files/work/${id}/${k}/${i}`} />
                <div className="flex gap-2">
                  <button className={btnCls}>{t("save")}</button>
                  <Link href={`/work/item/${id}`} className="flex h-10 items-center rounded-[10px] border border-line px-4 text-sm">{t("cancel")}</Link>
                </div>
              </ActionForm>
            )}
            {privileged && ab.extra("work", "reassign") && !editing && (
              <ActionForm action={reassignAction.bind(null, id)} className="flex gap-2 border-t border-line-soft pt-3">
                <select name="assignee" defaultValue={item.assigneeUserId ?? ""} className={inputCls} aria-label={t("assignee")}>
                  <option value="">—</option>
                  {users.filter((u) => u.active).map((u) => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </select>
                <button className={btnCls}>{t("save")}</button>
              </ActionForm>
            )}
          </div>

          {fileFields.length > 0 && (
            <div className={`${card} flex flex-col gap-3 px-[18px] py-4`}>
              <h2 className="text-[15px] font-bold">{t("files")}</h2>
              <div className="flex flex-wrap gap-2">
                {fileFields.flatMap((f) =>
                  (Array.isArray(d[f.key]) ? (d[f.key] as { name?: string; type?: string }[]) : []).map((file, i) => (
                    <a key={`${f.key}-${i}`} href={`/api/files/work/${id}/${f.key}/${i}`} className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-1.5 text-[13px] text-foreground hover:bg-background">
                      <span className="rounded bg-red-600 px-1.5 text-[10px] font-bold text-white">{(file.name?.split(".").pop() ?? "file").toUpperCase().slice(0, 4)}</span>
                      {label(f.labelAr, f.labelEn)}
                    </a>
                  )),
                )}
                {fileFields.every((f) => !Array.isArray(d[f.key]) || !(d[f.key] as unknown[]).length) && <p className="text-sm text-muted">{t("noFiles")}</p>}
                {canWrite && <Link href={`/work/item/${id}?edit=1`} className="flex items-center rounded-lg border border-dashed border-line px-3 py-1.5 text-[13px] text-brand">+ {t("edit")}</Link>}
              </div>
            </div>
          )}
        </section>

        <section className={`${card} flex min-w-0 flex-[3_1_460px] flex-col`}>
          <div role="tablist" className="flex flex-wrap border-b border-line px-2">
            {(["activity", "tasks", "chat", ...(ab.can("finance") ? (["money"] as const) : [])] as const).map((x) => (
              <Link key={x} role="tab" aria-selected={tab === x} href={tabHref(x)} className={`border-b-2 px-4 py-3 text-sm ${tab === x ? "border-brand font-semibold text-brand" : "border-transparent text-gray-600"}`}>
                {x === "money" ? tf("tab_money") : t(x === "activity" ? "activity" : x === "tasks" ? "tasks" : "conversation")}
              </Link>
            ))}
          </div>
          {tab === "activity" && (
            <>
              {canWrite && (
                <ActionForm action={noteAction.bind(null, id)} resetOnSuccess className="flex gap-2 border-b border-line-soft p-4">
                  <label className="sr-only" htmlFor="note">{t("notePlaceholder")}</label>
                  <textarea id="note" name="body" required rows={2} placeholder={t("notePlaceholder")} className="flex-1 resize-y rounded-xl border border-line bg-[#FFFBEB] px-3 py-2 text-sm outline-none focus:border-brand" />
                  <button className={`${btnCls} self-end`}>{t("add")}</button>
                </ActionForm>
              )}
              <ol className="flex flex-col px-[18px] pb-4">
                {activity.length === 0 && <li className="py-6 text-center text-sm text-muted">{t("noActivity")}</li>}
                {activity.map((e, i) => (
                  <li key={i} className="flex gap-3 border-t border-line-soft py-3 first:border-t-0">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${e.kind === "note" ? "bg-amber-100 text-amber-800" : "bg-line-soft text-gray-700"}`}>
                      {e.kind === "note" ? initialOf(e.who) : "•"}
                    </span>
                    <div className="flex flex-1 flex-col gap-0.5">
                      <span className={`whitespace-pre-wrap text-[13px] ${e.kind === "note" ? "rounded-lg bg-[#FFFBEB] px-2.5 py-1.5" : ""}`}>{e.text}</span>
                      <span className="text-xs text-gray-500">{e.who && `${e.who} · `}{dt.at(e.at)}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </>
          )}
          {tab === "tasks" && (
            <div className="p-4">{ab.can("tasks") && <TasksBox actor={a} workItemId={id} contactId={contact.id} canWrite={ab.can("tasks", "write")} />}</div>
          )}
          {tab === "money" && (
            <div className="p-4"><FinanceBox actor={a} workItemId={id} canWrite={ab.can("finance", "write")} /></div>
          )}
          {tab === "chat" && (
            <div className="p-6 text-center">
              {conv[0] && ab.can("inbox") ? (
                <Link href={`/inbox/${conv[0].id}`} className="inline-flex h-10 items-center rounded-[10px] bg-brand px-4 font-semibold text-brand-ink">{t("openChat")}</Link>
              ) : (
                <p className="text-sm text-muted">{t("noChat")}</p>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
