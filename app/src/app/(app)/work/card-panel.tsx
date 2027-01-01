import { getCurrency, getDates } from "@/lib/dates-server";
import Link from "next/link";
import { ChatDrawerButton } from "@/components/chat-drawer";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf, type SessionUser } from "@/lib/auth";
import { abilities } from "@/lib/guard";
import { getWorkItem, userNames } from "@/lib/work/service";
import { CardOrigin } from "./card-origin";
import { listNotes } from "@/lib/work/notes";
import type { FieldDef } from "@/lib/work/defaults";
import { ActionForm } from "@/components/action-form";
import { btnCls } from "@/components/ui-classes";
import { fieldText } from "@/components/fields/field-inputs";
import { Icon } from "@/components/icons";
import { ConfirmDelete } from "@/components/confirm-delete";
import { avatarColors, initialOf } from "@/lib/ui/avatar";
import { formatPhone } from "@/lib/ui/phone";
import { noteAction, reassignAction } from "./actions";
import { CloseButtons, StageStepper } from "./item/[id]/item-ui";
import { deleteWorkItemConfirmed } from "../delete-actions";

/**
 * A card opened from the board: a side panel that keeps the board in view.
 * The customer's name opens their profile; «Chat» opens their conversation.
 */
export async function CardPanel({ id, user, closeHref }: { id: string; user: SessionUser; closeHref: string }) {
  const a = actorOf(user);
  const ab = abilities(user);
  const t = await getTranslations("work.item");
  const tp = await getTranslations("work.panel");
  const tw = await getTranslations("work");
  const locale = await getLocale();
  const currency = await getCurrency();
  const when = await getDates();
  const data = await getWorkItem(a, id);
  if (!data) return null;
  const { item, type, contact, history } = data;
  const [users, notes] = await Promise.all([userNames(a), listNotes(a, id)]);
  const name = new Map(users.map((u) => [u.id, u.name]));
  const label = (ar: string, en: string) => (locale === "en" ? en : ar);
  const privileged = user.role !== "agent";
  const canWrite = ab.can("work", "write");
  const canClose = ab.extra("work", "close") || privileged;
  const fields = type.fields as FieldDef[];
  const d = item.data as Record<string, unknown>;
  const shown = fields.filter((f) => f.type !== "file" && d[f.key] !== undefined && d[f.key] !== null && d[f.key] !== "");
  const files = fields.filter((f) => f.type === "file").flatMap((f) => (Array.isArray(d[f.key]) ? (d[f.key] as { name?: string }[]) : []).map((file, i) => ({ f, file, i })));
  const title = item.title || contact.name || formatPhone(contact.phone);
  const activity = [
    ...notes.map((n) => ({ at: n.createdAt, kind: "note" as const, who: n.userId ? (name.get(n.userId) ?? "") : "", text: n.body })),
    ...history.map((h) => ({ at: h.at, kind: "event" as const, who: h.actorUserId ? (name.get(h.actorUserId) ?? "") : "", text: t.has(`audit.${h.action}`) ? t(`audit.${h.action}` as "audit.created") : h.action })),
  ]
    .sort((x, y) => y.at.getTime() - x.at.getTime())
    .slice(0, 8);
  const dt = "text-xs text-gray-500";

  return (
    <aside
      aria-label={tp("label", { title })}
      className="fixed inset-y-0 end-0 z-40 flex w-full flex-col border-s border-line bg-surface shadow-2xl md:w-[480px]"
    >
      <header className="flex flex-col gap-3 border-b border-line px-5 py-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="text-xs text-gray-500">{label(type.nameAr, type.nameEn)} #{item.ref}</div>
            <h2 className="text-lg font-bold leading-snug">{title}</h2>
          </div>
          <Link href={`/work/item/${id}`} className="flex h-9 items-center rounded-[10px] border border-line px-3 text-[13px] font-semibold hover:bg-background">{tp("fullPage")}</Link>
          <Link href={closeHref} scroll={false} aria-label={tp("close")} className="flex h-9 w-9 items-center justify-center rounded-[10px] text-subtle hover:bg-background">
            <Icon name="close" size={18} />
          </Link>
        </div>
        {/* The customer, one tap from their profile and their chat. */}
        <div className="flex items-center gap-3 rounded-[12px] bg-background px-3 py-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold" style={avatarColors(contact.phone)}>{initialOf(contact.name)}</span>
          <div className="min-w-0 flex-1">
            <Link href={`/contacts/${contact.id}`} className="block truncate font-semibold text-foreground hover:text-brand">{contact.name ?? formatPhone(contact.phone)}</Link>
            <bdi dir="ltr" className="text-xs text-gray-500">{formatPhone(contact.phone)}</bdi>
          </div>
          {ab.can("inbox") && (
            <ChatDrawerButton contactId={contact.id} title={contact.name ?? formatPhone(contact.phone)} ariaLabel={tp("chat")} className="flex h-9 items-center gap-1.5 rounded-[10px] bg-brand px-3 text-[13px] font-semibold text-brand-ink">
              <Icon name="inbox" size={15} />
              {tp("chat")}
            </ChatDrawerButton>
          )}
        </div>
      </header>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
        <StageStepper id={id} stages={type.stages.map((st) => ({ key: st.key, name: label(st.nameAr, st.nameEn) }))} current={item.stage} canMove={canWrite && item.status === "open"} />
        <div className="flex flex-wrap items-center gap-2">
          {canClose && type.rules.statuses.length > 1 && (
            <CloseButtons id={id} statuses={type.rules.statuses} abandonedReasons={type.rules.abandonedReasons ?? []} lostReasons={type.rules.lostReasons ?? []} lostNeedsReason={!!type.rules.lostNeedsReason} status={item.status} />
          )}
          {item.status === "lost" ? (
            <span className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-800">{tw("statuses.lost")}{item.statusReason ? `: ${item.statusReason}` : ""}</span>
          ) : (
            item.status !== "open" && item.statusReason && <span className="text-xs text-gray-600">{item.statusReason}</span>
          )}
        </div>

        <dl className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-0.5">
            <dt className={dt}>{t("assignee")}</dt>
            <dd className="font-medium">{item.assigneeUserId ? name.get(item.assigneeUserId) : item.formerAssigneeName ? t("formerStaff", { name: item.formerAssigneeName }) : "—"}</dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className={dt}>{t("created")}</dt>
            <dd className="font-medium">{when.at(item.createdAt)}</dd>
          </div>
          <CardOrigin item={item} names={name} form={data.formName} dt={dt} />
          {shown.map((f) => (
            <div key={f.key} className={`flex flex-col gap-0.5 ${f.type === "longtext" ? "col-span-2" : ""}`}>
              <dt className={dt}>{label(f.labelAr, f.labelEn)}</dt>
              <dd className="break-words font-medium">{fieldText(f, d[f.key], locale, when.format, currency) || String(d[f.key])}</dd>
            </div>
          ))}
        </dl>
        {privileged && ab.extra("work", "reassign") && (
          <ActionForm action={reassignAction.bind(null, id)} className="flex gap-2">
            <select name="assignee" defaultValue={item.assigneeUserId ?? ""} aria-label={t("assignee")} className="h-10 flex-1 rounded-[10px] border border-line bg-surface px-3 text-sm">
              <option value="">—</option>
              {users.filter((u) => u.active).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <button className={btnCls}>{t("save")}</button>
          </ActionForm>
        )}
        {files.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {files.map(({ f, file, i }) => (
              <a key={`${f.key}-${i}`} href={`/api/files/work/${id}/${f.key}/${i}`} className="rounded-lg border border-line px-2.5 py-1 text-[13px] text-foreground hover:bg-background">
                {label(f.labelAr, f.labelEn)}: {file.name ?? `#${i + 1}`}
              </a>
            ))}
          </div>
        )}
        {canWrite && <Link href={`/work/item/${id}?edit=1`} className="self-start text-[13px] font-semibold">{tp("editFields")}</Link>}

        <section className="flex flex-col gap-2 border-t border-line-soft pt-3">
          <h3 className="text-[15px] font-bold">{t("activity")}</h3>
          {canWrite && (
            <ActionForm action={noteAction.bind(null, id)} resetOnSuccess className="flex gap-2">
              <label className="sr-only" htmlFor="panel-note">{t("notePlaceholder")}</label>
              <textarea id="panel-note" name="body" required rows={2} placeholder={t("notePlaceholder")} className="flex-1 resize-y rounded-xl border border-line bg-[#FFFBEB] px-3 py-2 text-sm outline-none focus:border-brand" />
              <button className={`${btnCls} self-end`}>{t("add")}</button>
            </ActionForm>
          )}
          <ol className="flex flex-col">
            {activity.length === 0 && <li className="py-4 text-center text-sm text-muted">{t("noActivity")}</li>}
            {activity.map((e, i) => (
              <li key={i} className="flex gap-2.5 border-t border-line-soft py-2.5 first:border-t-0">
                <span className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${e.kind === "note" ? "bg-amber-500" : "bg-gray-300"}`} />
                <div className="min-w-0 flex-1">
                  <div className="whitespace-pre-wrap break-words text-[13px]">{e.text}</div>
                  <div className="text-xs text-gray-500">{e.who && `${e.who} · `}{when.at(e.at)}</div>
                </div>
              </li>
            ))}
          </ol>
          <Link href={`/work/item/${id}`} className="self-start text-[13px]">{tp("allActivity")}</Link>
        </section>
      </div>
      {user.role === "admin" && (
        <footer className="flex justify-end border-t border-line px-5 py-3">
          <ConfirmDelete variant="link" action={deleteWorkItemConfirmed.bind(null, id)} title={t("deleteTitle", { title })} body={t("deleteBody")} redirectTo={closeHref} />
        </footer>
      )}
    </aside>
  );
}
