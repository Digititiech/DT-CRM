import Link from "next/link";
import { formatPhone } from "@/lib/ui/phone";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { abilities, requireFeature } from "@/lib/guard";
import { TasksBox } from "@/components/tasks-box";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { CONTACT_FIELDS_KEY, type FieldDef } from "@/lib/work/defaults";
import { getContact, listTypes, userNames } from "@/lib/work/service";
import { contactTimeline } from "@/lib/contacts/profile";
import { avatarColors, initialOf } from "@/lib/ui/avatar";
import { tagColors } from "@/lib/ui/tags";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { FieldInputs } from "@/components/fields/field-inputs";
import { assignOwnerAction, newTicketAction, saveContactAction, setFollowersAction } from "../actions";
import { DndSwitch, HeaderActions } from "./profile-actions";

const STATUS_STYLE: Record<string, string> = {
  open: "bg-blue-100 text-blue-800",
  won: "bg-green-100 text-green-800",
  lost: "bg-red-100 text-red-800",
  abandoned: "bg-gray-100 text-gray-600",
};
const KIND_STYLE: Record<string, [string, string]> = {
  request: ["#CCFBF1", "#115E59"],
  message: ["#DCFCE7", "#166534"],
  change: ["#F3F4F6", "#374151"],
};

/** Customer profile from the approved design. */
export default async function ContactPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireFeature("contacts");
  const ab = abilities(user);
  const a = actorOf(user);
  const t = await getTranslations("contacts");
  const tp = await getTranslations("contacts.profile");
  const locale = await getLocale();
  const fmt = await getFormatter();
  const data = await getContact(a, id);
  if (!data) notFound();
  const { contact, followers, tags, conversations, items } = data;
  const filter = (["all", "request", "message", "archived"].includes(sp.h ?? "") ? sp.h : "all") as "all" | "request" | "message" | "archived";
  const [users, types, fields, timeline] = await Promise.all([
    userNames(a),
    listTypes(a),
    withActor(a, async (tx) => ((await tx.select().from(s.setting).where(eq(s.setting.key, CONTACT_FIELDS_KEY)))[0]?.value ?? []) as FieldDef[]),
    contactTimeline(a, id, filter),
  ]);
  const active = users.filter((u) => u.active);
  const name = new Map(users.map((u) => [u.id, u.name]));
  const privileged = user.role !== "agent";
  const canWrite = ab.can("contacts", "write");
  const canFollowers = privileged || contact.ownerUserId === user.id;
  const typeName = (ar: string, en: string) => (locale === "en" ? en : ar);
  const display = contact.name ?? t("noName");
  const custom = (contact.custom ?? {}) as Record<string, unknown>;
  const filled = fields.filter((f) => custom[f.key] !== undefined && custom[f.key] !== null && custom[f.key] !== "" && f.type !== "file");
  const editing = sp.edit === "1";
  const consent = contact.consent as { source?: string; at?: string } | null;
  const newestChat = [...conversations].sort((x, y) => (y.lastMessageAt?.getTime() ?? 0) - (x.lastMessageAt?.getTime() ?? 0))[0];
  const card = "flex flex-col gap-3 rounded-[14px] border border-line bg-surface px-[18px] py-4";
  const tVars = (v: Record<string, string>) => ({ ...v, type: locale === "en" ? v.typeEn ?? v.type : v.type, status: v.status ? tp(`statuses.${v.status}` as "statuses.open") : "" });

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 py-5 md:px-7">
      <nav aria-label="breadcrumb" className="flex items-center gap-2 text-[13px] text-gray-600">
        <Link href="/contacts">{t("title")}</Link>
        <span aria-hidden>›</span>
        <span>{display}</span>
      </nav>

      <div className="flex flex-wrap items-center gap-4 rounded-[14px] border border-line bg-surface px-5 py-[18px]">
        <div className="flex h-16 w-16 items-center justify-center rounded-full text-2xl font-bold" style={avatarColors(contact.phone)}>{initialOf(contact.name)}</div>
        <div className="flex min-w-[220px] flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[22px] font-bold">{display}</h1>
            {tags.map((tg) => (
              <span key={tg.id} className="rounded-[10px] px-2.5 py-0.5 text-xs" style={tagColors(tg.name)}>{tg.name}</span>
            ))}
            {contact.dnd && <span className="rounded-[10px] bg-gray-100 px-2.5 py-0.5 text-xs text-gray-700">{t("dnd")}</span>}
            {contact.archivedAt && <span className="rounded-[10px] bg-gray-100 px-2.5 py-0.5 text-xs text-gray-700">{t("archived")}</span>}
          </div>
          <div className="flex flex-wrap gap-3.5 text-[13px] text-gray-600">
            <bdi dir="ltr">{formatPhone(contact.phone)}</bdi>
            <span>{t("owner")}: {contact.ownerUserId ? (name.get(contact.ownerUserId) ?? "—") : t("noOwner")}</span>
            {followers.length > 0 && <span>{t("followers")}: {followers.map((f) => name.get(f)).filter(Boolean).join("، ")}</span>}
            <span>{tp("since", { date: fmt.dateTime(contact.createdAt, { month: "long", year: "numeric" }) })}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {newestChat && ab.can("inbox") && (
            <Link href={`/inbox/${newestChat.id}`} className="flex h-10 items-center rounded-[10px] bg-brand px-3.5 font-semibold text-brand-ink">{tp("chat")}</Link>
          )}
          <HeaderActions id={id} archived={!!contact.archivedAt} canWrite={canWrite} canDelete={user.role === "admin"} label={contact.name || "+" + contact.phone} />
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-4">
        <section className="flex min-w-0 flex-[2_1_340px] flex-col gap-4">
          <div className={card}>
            <h2 className="text-[15px] font-bold">{tp("contact")}</h2>
            <DndSwitch id={id} on={contact.dnd} canWrite={canWrite} />
            <p className="text-xs text-gray-600">
              {consent?.source ? tp("consent", { source: consent.source, date: consent.at ? fmt.dateTime(new Date(consent.at), { dateStyle: "medium" }) : "" }) : tp("noConsent")}
            </p>
          </div>

          <div className={card}>
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold">{tp("fields")}</h2>
              {canWrite && !editing && <Link href={`/contacts/${id}?edit=1`} className="text-[13px]">{tp("edit")}</Link>}
            </div>
            {editing ? (
              <ActionForm action={saveContactAction.bind(null, id)} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="text-sm text-muted">{t("name")}</span>
                    <input name="name" defaultValue={contact.name ?? ""} className={inputCls} />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-sm text-muted">{t("email")}</span>
                    <input name="email" type="email" dir="ltr" defaultValue={contact.email ?? ""} className={inputCls} />
                  </label>
                </div>
                <FieldInputs fields={fields} values={custom} locale={locale} fileLink={(k, i) => `/api/files/contact/${id}/${k}/${i}`} />
                <div className="flex gap-2">
                  <button className={btnCls}>{t("save")}</button>
                  <Link href={`/contacts/${id}`} className="flex h-10 items-center rounded-[10px] border border-line px-4 text-sm">{t("cancel")}</Link>
                </div>
              </ActionForm>
            ) : (
              <dl className="grid grid-cols-2 gap-3">
                {contact.email && (
                  <div className="flex flex-col gap-0.5">
                    <dt className="text-xs text-gray-500">{t("email")}</dt>
                    <dd className="font-medium" dir="ltr">{contact.email}</dd>
                  </div>
                )}
                {filled.map((f) => (
                  <div key={f.key} className="flex flex-col gap-0.5">
                    <dt className="text-xs text-gray-500">{locale === "en" ? f.labelEn ?? f.labelAr : f.labelAr}</dt>
                    <dd className="font-medium break-words">{Array.isArray(custom[f.key]) ? (custom[f.key] as unknown[]).join("، ") : String(custom[f.key])}</dd>
                  </div>
                ))}
                {fields.filter((f) => f.type === "file" && Array.isArray(custom[f.key]) && (custom[f.key] as unknown[]).length).map((f) => (
                  <div key={f.key} className="col-span-2 flex flex-col gap-0.5">
                    <dt className="text-xs text-gray-500">{locale === "en" ? f.labelEn ?? f.labelAr : f.labelAr}</dt>
                    <dd className="flex flex-wrap gap-2">
                      {(custom[f.key] as { name?: string }[]).map((file, i) => (
                        <a key={i} href={`/api/files/contact/${id}/${f.key}/${i}`} className="rounded-md border border-line px-2 py-1 text-xs">{file.name ?? `#${i + 1}`}</a>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          <div className={card}>
            <h2 className="text-[15px] font-bold">{tp("requests")}</h2>
            {items.length === 0 && <p className="text-sm text-muted">{tp("noRequests")}</p>}
            {items.slice(0, 12).map((w) => (
              <Link key={w.id} href={`/work/item/${w.id}`} className="flex items-center gap-2.5 rounded-[10px] border border-line px-3 py-2.5 text-foreground hover:bg-background">
                <span className="flex-1 text-[13px] font-semibold">{typeName(w.typeName, w.typeNameEn)} #{w.ref}</span>
                <span className={`rounded-md px-2 py-0.5 text-xs ${STATUS_STYLE[w.status] ?? ""}`}>
                  {tp(`statuses.${w.status}` as "statuses.open")}
                  {w.archivedAt && ` · ${t("archived")}`}
                </span>
              </Link>
            ))}
            {canWrite && types.length > 0 && (
              <ActionForm action={newTicketAction.bind(null, id)} className="flex flex-wrap gap-2 pt-1">
                <select name="type" className={`${inputCls} !w-44`} aria-label={t("type")}>
                  {types.map((ty) => (
                    <option key={ty.key} value={ty.key}>{typeName(ty.nameAr, ty.nameEn)}</option>
                  ))}
                </select>
                <button className={btnCls}>{t("newTicket")}</button>
              </ActionForm>
            )}
          </div>

          {ab.can("tasks") && <TasksBox actor={a} contactId={id} canWrite={ab.can("tasks", "write")} />}

          {(privileged || canFollowers) && (
            <div className={card}>
              <h2 className="text-[15px] font-bold">{tp("manage")}</h2>
              {privileged && ab.can("assignment", "write") && (
                <ActionForm action={assignOwnerAction.bind(null, id)} className="flex gap-2">
                  <select name="owner" defaultValue={contact.ownerUserId ?? ""} className={inputCls} aria-label={t("owner")}>
                    <option value="">{t("noOwner")}</option>
                    {active.map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                  <button className={btnCls}>{t("assign")}</button>
                </ActionForm>
              )}
              {canFollowers && (
                <ActionForm action={setFollowersAction.bind(null, id)} className="space-y-2">
                  <p className="text-xs font-semibold text-subtle">{t("followers")}</p>
                  <div className="grid grid-cols-2 gap-1">
                    {active.filter((u) => u.id !== contact.ownerUserId).map((u) => (
                      <label key={u.id} className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="followers" value={u.id} defaultChecked={followers.includes(u.id)} /> {u.name}
                      </label>
                    ))}
                  </div>
                  <button className={btnCls}>{t("save")}</button>
                </ActionForm>
              )}
            </div>
          )}
        </section>

        <section className="flex min-w-0 flex-[3_1_460px] flex-col rounded-[14px] border border-line bg-surface">
          <div className="flex flex-wrap items-center gap-2.5 border-b border-line px-[18px] py-3.5">
            <h2 className="flex-1 text-[15px] font-bold">{t("history")}</h2>
            <div role="group" aria-label={t("history")} className="flex flex-wrap gap-1.5">
              {(["all", "request", "message", "archived"] as const).map((f) => (
                <Link
                  key={f}
                  href={f === "all" ? `/contacts/${id}` : `/contacts/${id}?h=${f}`}
                  aria-pressed={filter === f}
                  className={`flex h-8 items-center rounded-2xl px-3 text-xs ${filter === f ? "bg-brand text-white" : "border border-line bg-surface text-gray-700"}`}
                >
                  {tp(f === "all" ? "filterAll" : f === "request" ? "filterRequests" : f === "message" ? "filterMessages" : "filterArchived")}
                </Link>
              ))}
            </div>
          </div>
          <ol className="flex flex-col px-[18px] pb-4 pt-1.5">
            {timeline.length === 0 && <li className="py-6 text-center text-sm text-muted">{tp("noHistory")}</li>}
            {timeline.map((h, i) => {
              const [bg, fg] = KIND_STYLE[h.kind];
              const text = h.key.startsWith("audit.") ? tp(h.key as "audit.archived") : tp(h.key as "itemCreated", tVars(h.vars));
              const body = (
                <>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold" style={{ background: bg, color: fg }}>
                    {text.trim().charAt(0)}
                  </span>
                  <div className="flex flex-1 flex-col gap-0.5">
                    <span className="text-[13px]">{text}</span>
                    <span className="text-xs text-gray-500">{fmt.dateTime(h.at, { dateStyle: "medium", timeStyle: "short" })}</span>
                  </div>
                  {h.archived && <span className="self-center rounded-md bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600">{t("archived")} · {tp("open")}</span>}
                </>
              );
              return (
                <li key={i} className="border-t border-line-soft first:border-t-0">
                  {h.href ? <Link href={h.href} className="flex gap-3 py-3 text-foreground hover:bg-background">{body}</Link> : <div className="flex gap-3 py-3">{body}</div>}
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}
