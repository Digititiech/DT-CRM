import { writeDay } from "@/lib/dates";
import { Fragment } from "react";
import { getDates } from "@/lib/dates-server";
import Link from "next/link";
import { ChatDrawerButton } from "@/components/chat-drawer";
import { NewChatButton } from "@/components/new-chat";
import { formatPhone } from "@/lib/ui/phone";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { abilities, requireFeature } from "@/lib/guard";
import { TasksBox } from "@/components/tasks-box";
import { FinanceBox } from "@/components/finance-box";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { CONTACT_FIELDS_KEY, type FieldDef } from "@/lib/work/defaults";
import { getContact, listTypes, userNames } from "@/lib/work/service";
import { contactTimeline } from "@/lib/contacts/profile";
import { listTags } from "@/lib/contacts/list";
import { avatarColors, initialOf } from "@/lib/ui/avatar";
import { countryOf, flag } from "@/lib/phone/countries";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { FieldInputs } from "@/components/fields/field-inputs";
import { PhoneInput } from "@/components/phone-input";
import { Icon } from "@/components/icons";
import { newTicketAction, saveContactAction } from "../actions";
import { DndSwitch, FollowersPicker, HeaderActions, OwnerPicker, TagsPicker } from "./profile-actions";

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
type Tab = "cards" | "tasks" | "history" | "money";

/**
 * Customer profile. Who they are and who handles them sits at the top and is
 * changed in place; key fields next, the rest under «More»; then their cards,
 * tasks and history in tabs.
 */
export default async function ContactPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireFeature("contacts");
  const ab = abilities(user);
  const a = actorOf(user);
  const t = await getTranslations("contacts");
  const tp = await getTranslations("contacts.profile");
  const tf = await getTranslations("finance");
  const locale = await getLocale();
  const fmt = await getFormatter();
  const when = await getDates();
  const data = await getContact(a, id);
  if (!data) notFound();
  const { contact, followers, tags, items } = data;
  const tab: Tab = sp.tab === "tasks" || sp.tab === "history" || (sp.tab === "money" && ab.can("finance")) ? sp.tab : "cards";
  const filter = (["all", "request", "message", "archived"].includes(sp.h ?? "") ? sp.h : "all") as "all" | "request" | "message" | "archived";
  const [users, types, fields, timeline, allTags] = await Promise.all([
    userNames(a),
    listTypes(a),
    withActor(a, async (tx) => ((await tx.select().from(s.setting).where(eq(s.setting.key, CONTACT_FIELDS_KEY)))[0]?.value ?? []) as FieldDef[]),
    tab === "history" ? contactTimeline(a, id, filter) : Promise.resolve([]),
    ab.can("tags", "write") ? listTags(a) : Promise.resolve([]),
  ]);
  const active = users.filter((u) => u.active).map((u) => ({ id: u.id, name: u.name }));
  const name = new Map(users.map((u) => [u.id, u.name]));
  const privileged = user.role !== "agent";
  const canWrite = ab.can("contacts", "write");
  const canStart = ab.can("inbox", "write") && ab.extra("inbox", "start_chat") && /^\d+$/.test(contact.phone) && !contact.isGroup && (user.role !== "agent" || contact.ownerUserId === user.id);
  const canAssign = privileged && ab.can("assignment", "write");
  const canFollowers = ab.can("assignment", "write") && (privileged || contact.ownerUserId === user.id);
  const label = (ar: string, en?: string | null) => (locale === "en" ? en || ar : ar);
  const display = contact.name ?? t("noName");
  const custom = (contact.custom ?? {}) as Record<string, unknown>;
  const has = (f: FieldDef) => custom[f.key] !== undefined && custom[f.key] !== null && custom[f.key] !== "" && !(Array.isArray(custom[f.key]) && !(custom[f.key] as unknown[]).length);
  const anyPinned = fields.some((f) => f.pinned);
  // Key fields: the ones the admin pinned, or (until then) the first six with a value.
  const keyFields = anyPinned ? fields.filter((f) => f.pinned) : fields.filter((f) => has(f) && f.type !== "file").slice(0, 6);
  const moreFields = fields.filter((f) => !keyFields.includes(f) && has(f));
  const editing = sp.edit === "1";
  const consent = contact.consent as { source?: string; at?: string } | null;
  const country = countryOf(contact.phone);
  const openItems = items.filter((w) => w.status === "open" && !w.archivedAt);
  const stageName = (typeKey: string, stage: string) => {
    const ty = types.find((x) => x.key === typeKey);
    const st = ty?.stages.find((x) => x.key === stage);
    return st ? label(st.nameAr, st.nameEn) : stage;
  };
  const tVars = (v: Record<string, string>) => ({ ...v, type: locale === "en" ? v.typeEn ?? v.type : v.type, status: v.status ? tp(`statuses.${v.status}` as "statuses.open") : "" });
  const value = (f: FieldDef) => {
    const v = custom[f.key];
    if (f.type === "file" && Array.isArray(v))
      return (
        <span className="flex flex-wrap gap-1.5">
          {(v as { name?: string }[]).map((file, i) => (
            <a key={i} href={`/api/files/contact/${id}/${f.key}/${i}`} className="rounded-md border border-line px-2 py-0.5 text-xs">{file.name ?? `#${i + 1}`}</a>
          ))}
        </span>
      );
    const opt = (x: unknown) => { const o = f.options?.find((y) => y.value === x); return o ? label(o.labelAr, o.labelEn) : String(x); };
    if (v === undefined || v === null || v === "") return <span className="text-subtle">—</span>;
    if (f.type === "date") return <bdi dir="ltr">{writeDay(String(v).slice(0, 10), when.format) || String(v)}</bdi>;
    if (f.type === "phone") return <bdi dir="ltr">{formatPhone(String(v))}</bdi>;
    return Array.isArray(v) ? v.map(opt).join("، ") : opt(v);
  };
  const tabLink = (k: Tab, text: string, n?: number) => (
    <Link
      key={k}
      href={k === "cards" ? `/contacts/${id}` : `/contacts/${id}?tab=${k}`}
      aria-current={tab === k ? "page" : undefined}
      className={`flex h-11 items-center gap-1.5 border-b-2 px-3 text-sm ${tab === k ? "border-brand font-semibold text-brand" : "border-transparent text-gray-600 hover:text-foreground"}`}
    >
      {text}
      {n !== undefined && <span className="rounded-full bg-line-soft px-1.5 text-xs text-gray-600">{n}</span>}
    </Link>
  );
  const row = "flex flex-col gap-0.5";
  const dt = "text-xs text-gray-500";

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 py-5 md:px-7">
      <nav aria-label="breadcrumb" className="flex items-center gap-2 text-[13px] text-gray-600">
        <Link href="/contacts">{t("title")}</Link>
        <span aria-hidden>›</span>
        <span>{display}</span>
      </nav>

      {/* Who they are, who handles them, and what to do next. */}
      <header className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface px-5 py-4">
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-xl font-bold" style={avatarColors(contact.phone)}>{initialOf(contact.name)}</div>
          <div className="flex min-w-[220px] flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[22px] font-bold leading-tight">{display}</h1>
              {contact.dnd && <span className="rounded-[10px] bg-amber-100 px-2.5 py-0.5 text-xs text-amber-900">{t("dnd")}</span>}
              {contact.archivedAt && <span className="rounded-[10px] bg-gray-100 px-2.5 py-0.5 text-xs text-gray-700">{t("archived")}</span>}
              {user.companyIsOperator && user.platformRole && contact.externalId?.startsWith("tenant:") && (
                <a href={`/platform/companies/${contact.externalId.slice(7)}`} className="rounded-[10px] bg-gray-900 px-2.5 py-0.5 text-xs font-semibold text-white">{t("openTenant")}</a>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-gray-600">
              <span className="flex items-center gap-1.5">
                {country && <span aria-hidden>{flag(country.iso)}</span>}
                <bdi dir="ltr" className="font-medium text-foreground">{formatPhone(contact.phone)}</bdi>
              </span>
              {contact.email && <bdi dir="ltr">{contact.email}</bdi>}
              {data.aliases.length > 0 && <span>{tp("otherPhones")}: {data.aliases.map((x, i) => <Fragment key={x}>{i > 0 && "، "}<bdi dir="ltr">{x.startsWith("email:") ? x.slice(6) : formatPhone(x)}</bdi></Fragment>)}</span>}
              <span>{tp("since", { date: fmt.dateTime(contact.createdAt, { month: "long", year: "numeric" }) })}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {ab.can("inbox") && (
              <ChatDrawerButton contactId={id} title={contact.name ?? formatPhone(contact.phone)} ariaLabel={tp("chat")} className="flex h-10 items-center gap-1.5 rounded-[10px] bg-brand px-3.5 font-semibold text-brand-ink">
                <Icon name="inbox" size={16} />
                {tp("chat")}
              </ChatDrawerButton>
            )}
            {canStart && (
              <NewChatButton contactId={id} name={contact.name ?? formatPhone(contact.phone)} label={t("newChat")} className="flex h-10 items-center gap-1.5 rounded-[10px] border border-brand px-3 text-[13px] font-semibold text-brand hover:bg-brand-soft">
                <Icon name="plus" size={16} />
                {t("newChat")}
              </NewChatButton>
            )}
            {canWrite && !editing && (
              <Link href={`/contacts/${id}?edit=1`} className="flex h-10 items-center gap-1.5 rounded-[10px] border border-line px-3 text-[13px] font-semibold hover:bg-background">
                {tp("editData")}
              </Link>
            )}
            <HeaderActions id={id} archived={!!contact.archivedAt} canWrite={canWrite} canDelete={user.role === "admin"} label={contact.name || "+" + contact.phone} />
          </div>
        </div>
        <dl className="grid gap-x-6 gap-y-2 border-t border-line-soft pt-3 text-[13px] sm:grid-cols-[auto_1fr]">
          <dt className="self-center text-gray-500">{t("owner")}</dt>
          <dd><OwnerPicker id={id} owner={contact.ownerUserId} people={active} canChange={canAssign} /></dd>
          <dt className="self-center text-gray-500">{t("followers")}</dt>
          <dd>
            {canFollowers ? (
              <FollowersPicker id={id} followers={followers} people={active.filter((u) => u.id !== contact.ownerUserId)} />
            ) : (
              <span>{followers.map((f) => name.get(f)).filter(Boolean).join("، ") || "—"}</span>
            )}
          </dd>
          <dt className="self-center text-gray-500">{tp("tags")}</dt>
          <dd><TagsPicker id={id} tags={tags.map((x) => x.name)} all={allTags.map((x) => x.name)} canWrite={ab.can("tags", "write")} /></dd>
        </dl>
      </header>

      <div className="flex flex-wrap items-start gap-4">
        {/* Data: key fields first, the rest under «More». */}
        <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-4 lg:max-w-[380px]">
          <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface px-[18px] py-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold">{tp("fields")}</h2>
              {canWrite && !editing && <Link href={`/contacts/${id}?edit=1`} className="text-[13px]">{tp("edit")}</Link>}
            </div>
            {editing ? (
              <ActionForm action={saveContactAction.bind(null, id)} className="flex flex-col gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-sm text-muted">{t("name")}</span>
                  <input name="name" defaultValue={contact.name ?? ""} className={inputCls} />
                </label>
                <div className="flex flex-col gap-1">
                  <span className="text-sm text-muted">{t("phone")}</span>
                  <PhoneInput name="phone" defaultValue={contact.phone} required label={t("phone")} />
                  <span className="text-xs text-muted">{tp("phoneHelp")}</span>
                </div>
                <label className="flex flex-col gap-1">
                  <span className="text-sm text-muted">{t("email")}</span>
                  <input name="email" type="email" dir="ltr" defaultValue={contact.email ?? ""} className={inputCls} />
                </label>
                <FieldInputs fields={[...keyFields, ...fields.filter((f) => !keyFields.includes(f))]} values={custom} locale={locale} fileLink={(k, i) => `/api/files/contact/${id}/${k}/${i}`} />
                <div className="sticky bottom-16 flex gap-2 bg-surface py-2 md:bottom-0">
                  <button className={btnCls}>{t("save")}</button>
                  <Link href={`/contacts/${id}`} className="flex h-10 items-center rounded-[10px] border border-line px-4 text-sm">{t("cancel")}</Link>
                </div>
              </ActionForm>
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-3">
                  {keyFields.map((f) => (
                    <div key={f.key} className={`${row} ${f.type === "file" || f.type === "longtext" ? "col-span-2" : ""}`}>
                      <dt className={dt}>{label(f.labelAr, f.labelEn)}</dt>
                      <dd className="break-words font-medium">{value(f)}</dd>
                    </div>
                  ))}
                  {keyFields.length === 0 && <p className="col-span-2 text-sm text-muted">{tp("noFields")}</p>}
                </dl>
                {moreFields.length > 0 && (
                  <details className="group">
                    <summary className="cursor-pointer list-none text-[13px] font-semibold text-brand">
                      <span className="group-open:hidden">{tp("moreFields", { n: moreFields.length })}</span>
                      <span className="hidden group-open:inline">{tp("lessFields")}</span>
                    </summary>
                    <dl className="mt-3 grid grid-cols-2 gap-3">
                      {moreFields.map((f) => (
                        <div key={f.key} className={`${row} ${f.type === "file" || f.type === "longtext" ? "col-span-2" : ""}`}>
                          <dt className={dt}>{label(f.labelAr, f.labelEn)}</dt>
                          <dd className="break-words font-medium">{value(f)}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                )}
              </>
            )}
          </section>
          <section className="flex flex-col gap-2 rounded-[14px] border border-line bg-surface px-[18px] py-4">
            <h2 className="text-[15px] font-bold">{tp("contact")}</h2>
            <DndSwitch id={id} on={contact.dnd} canWrite={canWrite} />
            <p className="text-xs text-gray-600">
              {consent?.source ? tp("consent", { source: consent.source, date: consent.at ? when.day(consent.at) : "" }) : tp("noConsent")}
            </p>
          </section>
        </aside>

        {/* Their work: cards, tasks, history. */}
        <section className="flex min-w-0 flex-[2_1_460px] flex-col rounded-[14px] border border-line bg-surface">
          <nav aria-label={tp("sections")} className="flex flex-wrap items-center gap-1 border-b border-line px-3">
            {tabLink("cards", tp("requests"), openItems.length)}
            {ab.can("tasks") && tabLink("tasks", tp("tasks"))}
            {ab.can("finance") && tabLink("money", tf("tab_money"))}
            {tabLink("history", t("history"))}
          </nav>

          {tab === "cards" && (
            <div className="flex flex-col gap-2 p-4">
              {canWrite && types.length > 0 && (
                <ActionForm action={newTicketAction.bind(null, id)} className="flex flex-wrap gap-2 pb-2">
                  <select name="type" className={`${inputCls} !w-52`} aria-label={t("type")}>
                    {types.map((ty) => (
                      <option key={ty.key} value={ty.key}>{label(ty.nameAr, ty.nameEn)}</option>
                    ))}
                  </select>
                  <button className={btnCls}>+ {t("newTicket")}</button>
                </ActionForm>
              )}
              {items.length === 0 && <p className="py-6 text-center text-sm text-muted">{tp("noRequests")}</p>}
              {items.slice(0, 30).map((w) => (
                <Link key={w.id} href={`/work/item/${w.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] border border-line px-3 py-2.5 text-foreground hover:border-brand">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold">{w.title || `${label(w.typeName, w.typeNameEn)} #${w.ref}`}</span>
                    <span className="block text-xs text-gray-500">
                      {w.title && `${label(w.typeName, w.typeNameEn)} #${w.ref} · `}{stageName(w.typeKey, w.stage)}
                      {w.assigneeUserId && ` · ${name.get(w.assigneeUserId) ?? ""}`}
                    </span>
                  </span>
                  <span className={`rounded-md px-2 py-0.5 text-xs ${STATUS_STYLE[w.status] ?? ""}`}>
                    {tp(`statuses.${w.status}` as "statuses.open")}
                    {w.archivedAt && ` · ${t("archived")}`}
                  </span>
                </Link>
              ))}
            </div>
          )}

          {tab === "tasks" && ab.can("tasks") && (
            <div className="p-4">
              <TasksBox actor={a} contactId={id} canWrite={ab.can("tasks", "write")} />
            </div>
          )}

          {tab === "money" && (
            <div className="p-4">
              <FinanceBox actor={a} contactId={id} canWrite={ab.can("finance", "write")} />
            </div>
          )}

          {tab === "history" && (
            <>
              <div role="group" aria-label={t("history")} className="flex flex-wrap gap-1.5 px-4 pt-3">
                {(["all", "request", "message", "archived"] as const).map((f) => (
                  <Link
                    key={f}
                    href={f === "all" ? `/contacts/${id}?tab=history` : `/contacts/${id}?tab=history&h=${f}`}
                    aria-pressed={filter === f}
                    className={`flex h-8 items-center rounded-2xl px-3 text-xs ${filter === f ? "bg-brand text-white" : "border border-line bg-surface text-gray-700"}`}
                  >
                    {tp(f === "all" ? "filterAll" : f === "request" ? "filterRequests" : f === "message" ? "filterMessages" : "filterArchived")}
                  </Link>
                ))}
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
                        <span className="text-xs text-gray-500">{when.at(h.at)}</span>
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
            </>
          )}
        </section>
      </div>
    </div>
  );
}
