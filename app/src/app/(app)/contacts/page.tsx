import { getDates } from "@/lib/dates-server";
import Link from "next/link";
import { listSavedLists } from "@/lib/contacts/lists";
import { SaveList } from "./save-list";
import { formatPhone } from "@/lib/ui/phone";
import { getFormatter, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { abilities, requireFeature } from "@/lib/guard";
import { contactCounts, listContactsPage, listNumbers, listTags, type ContactQuery, type ContactView } from "@/lib/contacts/list";
import { userNames } from "@/lib/work/service";
import { avatarColors, initialOf } from "@/lib/ui/avatar";
import { tagColors } from "@/lib/ui/tags";
import { Icon } from "@/components/icons";
import { NewContact } from "./new-contact";
import { listDrafts } from "@/lib/campaigns/service";
import { AutoFilter } from "@/components/auto-filter";
import { ClickRow } from "@/components/click-row";
import { AddFromSearch } from "./add-from-search";
import { CampaignPick, PickAll, PickRow } from "./campaign-pick";
import { RuleBuilder, type RuleSources } from "./rule-builder";
import { NewChatButton } from "@/components/new-chat";
import { QuickAssign } from "./quick-assign";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { asc, desc, eq } from "drizzle-orm";
import { contactFieldDefs } from "@/lib/contacts/fields-admin";
import { getLocale } from "next-intl/server";

const VIEWS: ContactView[] = ["all", "mine", "unowned", "following", "archived"];

/** Customers list from the approved design: saved views, filters, table, paging. */
export default async function ContactsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await requireFeature("contacts");
  const a = abilities(user);
  const actor = actorOf(user);
  const t = await getTranslations("contacts");
  const fmt = await getFormatter();
  const dt = await getDates();
  const view = (VIEWS.includes(sp.view as ContactView) ? sp.view : "all") as ContactView;
  const currentQuery = new URLSearchParams(Object.entries(sp).filter(([k, v]) => ["view", "q", "tag", "owner", "number", "days", "sort", "rules"].includes(k) && v && !(k === "view" && v === "all")) as [string, string][]).toString();
  const q: ContactQuery = {
    view,
    q: sp.q ?? "",
    tag: sp.tag || null,
    owner: sp.owner || null,
    number: sp.number || null,
    activeDays: sp.days ? Number(sp.days) || null : null,
    rules: sp.rules || null,
    sort: (["recent", "added", "name"].includes(sp.sort ?? "") ? sp.sort : "recent") as ContactQuery["sort"],
    page: Number(sp.page) || 1,
    size: Number(sp.size) || 25,
  };
  const [list, counts, tags, numbers, people, lists] = await Promise.all([listContactsPage(actor, q), contactCounts(actor), listTags(actor), listNumbers(actor), userNames(actor), listSavedLists(actor)]);
  const name = new Map(people.map((p) => [p.id, p.name]));
  // What the advanced filter can choose from.
  const locale = await getLocale();
  const lab = (ar: string, en: string) => (locale === "en" ? en || ar : ar);
  const ruleSources: RuleSources = await withActor(actor, async (tx) => ({
    people: people.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name })),
    tags: tags.map((tg) => ({ id: tg.id, name: tg.name })),
    numbers: numbers.map((n) => ({ id: n.id, name: n.label })),
    types: (await tx.select({ key: s.workItemType.key, nameAr: s.workItemType.nameAr, nameEn: s.workItemType.nameEn, stages: s.workItemType.stages }).from(s.workItemType).where(eq(s.workItemType.active, true)).orderBy(asc(s.workItemType.position))).map((x) => ({
      key: x.key,
      name: lab(x.nameAr, x.nameEn),
      stages: (x.stages as { key: string; nameAr: string; nameEn: string }[]).map((st) => ({ id: st.key, name: lab(st.nameAr, st.nameEn) })),
    })),
    forms: (await tx.select({ id: s.form.id, name: s.form.name }).from(s.form).orderBy(asc(s.form.name))).map((x) => ({ id: x.id, name: x.name })),
    campaigns: user.role === "agent" ? [] : (await tx.select({ id: s.campaign.id, name: s.campaign.name }).from(s.campaign).orderBy(desc(s.campaign.createdAt)).limit(50)),
    fields: (await contactFieldDefs(tx)).filter((f) => f.type !== "file").map((f) => ({ key: f.key, label: lab(f.labelAr, f.labelEn), type: f.type, options: (f.options ?? []).map((o) => (typeof o === "string" ? { value: o, label: o } : { value: o.value, label: lab(o.labelAr ?? o.value, o.labelEn ?? o.value) })) })),
  }));
  const link = (over: Record<string, string | number | null>) => {
    const p = new URLSearchParams();
    const cur: Record<string, string | number | null | undefined> = { view, q: q.q, tag: q.tag, owner: q.owner, number: q.number, days: q.activeDays, rules: q.rules, sort: q.sort === "recent" ? null : q.sort, size: q.size === 25 ? null : q.size, ...over };
    for (const [k, v] of Object.entries(cur)) if (v !== null && v !== undefined && v !== "" && !(k === "view" && v === "all")) p.set(k, String(v));
    const s = p.toString();
    return `/contacts${s ? `?${s}` : ""}`;
  };
  const filtersOn = [q.tag, q.owner, q.number, q.activeDays].filter(Boolean).length;
  const countOf: Partial<Record<ContactView, number>> = { all: counts.all, mine: counts.mine, unowned: counts.unowned, archived: counts.archived };
  const from = list.total ? (list.page - 1) * list.size + 1 : 0;
  const to = Math.min(list.page * list.size, list.total);
  const sel = "h-9 rounded-[10px] border border-line bg-surface px-2 text-[13px]";
  const canCampaign = user.role !== "agent" && a.can("campaigns", "write");
  // The old assignment page lives here now: customers with no owner get an employee picker in their row.
  const canStart = a.can("inbox", "write") && a.extra("inbox", "start_chat");
  const canAssign = user.role !== "agent" && a.can("assignment", "write");
  const activePeople = people.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name }));
  // Picking customers is for anyone who can change them or send campaigns.
  const canPick = canCampaign || a.can("contacts", "write");
  const drafts = canCampaign ? await listDrafts(actor) : [];
  const canExport = a.extra("contacts", "export") || user.role === "admin";

  return (
    <div className="flex min-h-screen min-w-0 flex-col">
      <header className="flex flex-col gap-3 border-b border-line bg-surface px-4 pt-[18px] md:px-7">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="flex-1 text-[22px] font-bold">{t("title")}</h1>
          {canExport && (
            <a href={`/api/contacts/export?${new URLSearchParams(Object.entries({ view, q: q.q ?? "", tag: q.tag ?? "", owner: q.owner ?? "", number: q.number ?? "", days: String(q.activeDays ?? ""), rules: q.rules ?? "" }).filter(([, v]) => v)).toString()}`} className="flex h-10 items-center gap-1.5 rounded-[10px] border border-line bg-surface px-3.5 text-[13px] text-gray-700 hover:bg-background">
              <Icon name="download" size={16} />
              {t("export")}
            </a>
          )}
          {(a.extra("contacts", "import") || user.role === "admin") && (
            <Link href="/contacts/import" className="flex h-10 items-center gap-1.5 rounded-[10px] border border-line bg-surface px-3.5 text-[13px] text-gray-700 hover:bg-background">
              {t("importLink")}
            </Link>
          )}
          {a.can("contacts", "write") && <NewContact />}
        </div>
        <nav aria-label={t("title")} className="flex flex-wrap items-center gap-1">
          {VIEWS.map((v) => (
            <Link
              key={v}
              href={link({ view: v, page: null })}
              aria-current={v === view ? "page" : undefined}
              className={`flex h-[42px] items-center gap-2 whitespace-nowrap border-b-2 px-3.5 text-sm ${v === view ? "border-brand font-semibold text-brand" : "border-transparent text-gray-600 hover:text-foreground"}`}
            >
              {t(`views.${v}`)}
              {countOf[v] !== undefined && (
                <span className={`rounded-[10px] px-2 text-xs ${v === view ? "bg-teal-100 text-brand-dark" : "bg-line-soft text-muted"}`}>{fmt.number(countOf[v]!)}</span>
              )}
            </Link>
          ))}
          {lists.filter((l) => l.pinned).map((l) => {
            const active = currentQuery === l.query;
            return (
              <span key={l.id} className={`flex h-[42px] items-center gap-1 whitespace-nowrap border-b-2 px-3 text-sm ${active ? "border-brand font-semibold text-brand" : "border-transparent text-gray-600"}`}>
                <Link href={`/contacts?${l.query}`} aria-current={active ? "page" : undefined}>
                  ★ {l.name}
                </Link>

              </span>
            );
          })}
          {/* Until the team pins its own tabs, the three biggest tags show as tabs. */}
          {!lists.some((l) => l.pinned) && tags.slice(0, 3).map((tg) => (
            <Link key={tg.id} href={link({ view: "all", tag: tg.id, page: null })} aria-current={q.tag === tg.id ? "page" : undefined} className={`flex h-[42px] items-center whitespace-nowrap border-b-2 px-3.5 text-sm ${q.tag === tg.id ? "border-brand font-semibold text-brand" : "border-transparent text-gray-600"}`}>
              {tg.name}
            </Link>
          ))}
          <Link href="/contacts/lists" title={t("manage.title")} className="ms-auto flex h-[42px] items-center gap-1.5 whitespace-nowrap px-2 text-[13px] font-semibold text-gray-600 hover:text-brand">
            <Icon name="settings" size={15} />
            {t("manage.short")}
          </Link>
        </nav>
      </header>

      <div className="flex flex-col gap-3 px-4 py-4 md:px-7">
        <div className="flex flex-wrap items-center gap-3">
          {currentQuery && !lists.some((l) => l.query === currentQuery) && <SaveList query={currentQuery} canShare={user.role === "admin"} />}
          {canPick && (
            <span className="ms-auto">
              <CampaignPick
                total={view === "archived" ? 0 : list.total}
                filter={currentQuery}
                can={{ campaign: canCampaign && view !== "archived", assign: user.role === "admin" || a.can("assignment", "write"), edit: a.can("contacts", "write"), delete: user.role === "admin" && (a.extra("contacts", "delete") || user.role === "admin") }}
                people={people.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name }))}
                drafts={drafts}
              />
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <AutoFilter className="flex flex-1 flex-wrap items-center gap-2">
          {view !== "all" && <input type="hidden" name="view" value={view} />}
          {q.rules && <input type="hidden" name="rules" value={q.rules} />}
          <label className="sr-only" htmlFor="f-tag">{t("filters.tag")}</label>
          <select id="f-tag" name="tag" defaultValue={q.tag ?? ""} className={sel}>
            <option value="">{t("filters.anyTag")}</option>
            {tags.map((tg) => (
              <option key={tg.id} value={tg.id}>{tg.name} ({tg.n})</option>
            ))}
          </select>
          {user.role !== "agent" && (
            <>
              <label className="sr-only" htmlFor="f-owner">{t("filters.owner")}</label>
              <select id="f-owner" name="owner" defaultValue={q.owner ?? ""} className={sel}>
                <option value="">{t("filters.anyOwner")}</option>
                <option value="none">{t("noOwner")}</option>
                {people.filter((p) => p.active).map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </>
          )}
          <label className="sr-only" htmlFor="f-number">{t("filters.number")}</label>
          <select id="f-number" name="number" defaultValue={q.number ?? ""} className={sel}>
            <option value="">{t("filters.anyNumber")}</option>
            {numbers.map((n) => (
              <option key={n.id} value={n.id}>{n.label}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="f-days">{t("filters.active")}</label>
          <select id="f-days" name="days" defaultValue={q.activeDays ? String(q.activeDays) : ""} className={sel}>
            <option value="">{t("filters.active")}: {t("filters.anyTime")}</option>
            {[7, 30, 90, 365].map((d) => (
              <option key={d} value={d}>{t("filters.active")}: {t("filters.days", { n: d })}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="f-sort">{t("filters.sort")}</label>
          <select id="f-sort" name="sort" defaultValue={q.sort} className={sel}>
            <option value="recent">{t("filters.sort")}: {t("filters.recent")}</option>
            <option value="added">{t("filters.sort")}: {t("filters.added")}</option>
            <option value="name">{t("filters.sort")}: {t("filters.byName")}</option>
          </select>
          {filtersOn > 0 && <Link href={link({ tag: null, owner: null, number: null, days: null, page: null })} className="text-[13px] text-brand underline">{t("filters.clear")}</Link>}
          <span className="flex-1" />
          <label className="flex h-9 w-full items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-[13px] text-subtle sm:w-[260px]">
            <Icon name="search" size={15} />
            <span className="sr-only">{t("search")}</span>
            <input name="q" type="search" defaultValue={q.q} placeholder={t("search")} className="flex-1 bg-transparent text-foreground outline-none" />
          </label>
        </AutoFilter>
        <RuleBuilder src={ruleSources} />
        </div>

        <div className="overflow-x-auto rounded-[14px] border border-line bg-surface">
          <table className="stack w-full border-collapse text-[13px] md:min-w-[980px]">
            <thead className={canPick ? "stack-pickall" : undefined}>
              <tr className="bg-[#F9FAFB] text-xs text-gray-600">
                {canPick && <th scope="col" data-label={t("pick.all")} className="w-10 ps-4"><PickAll label={t("pick.all")} /></th>}
                {(["customer", "phone", "owner", "line", "tags", "added", "last"] as const).map((c, i) => (
                  <th key={c} scope="col" className={`px-2 py-3 text-start font-semibold ${i === 0 && !canPick ? "ps-4" : ""} ${c === "last" ? "pe-4" : ""}`}>{t(`cols.${c}`)}</th>
                ))}
                {canStart && <th scope="col" className="w-10 pe-4"><span className="sr-only">{t("newChat")}</span></th>}
              </tr>
            </thead>
            <tbody>
              {list.rows.length === 0 && (
                <tr>
                  <td colSpan={7 + (canPick ? 1 : 0) + (canStart ? 1 : 0)} className="p-8 text-center text-muted">
                    {q.q && a.can("contacts", "write") ? <AddFromSearch q={q.q} /> : t("empty")}
                  </td>
                </tr>
              )}
              {list.rows.map((r) => (
                <ClickRow key={r.id} href={`/contacts/${r.id}`} className="border-t border-line-soft hover:bg-background">
                  {canPick && <td className="stack-pick ps-4"><PickRow id={r.id} label={t("pick.one", { name: r.name ?? formatPhone(r.phone) })} /></td>}
                  <td className={`stack-main px-2 py-2.5 ${canPick ? "" : "ps-4"}`}>
                    <Link href={`/contacts/${r.id}`} className="flex items-center gap-2.5 text-foreground">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold" style={avatarColors(r.phone)}>{initialOf(r.name)}</span>
                      <span className="font-medium">{r.name ?? t("noName")}</span>
                      {r.dnd && <span className="rounded bg-gray-100 px-1.5 text-[11px] text-gray-600">{t("dnd")}</span>}
                    </Link>
                  </td>
                  <td data-label={t("cols.phone")} className="px-2 py-2.5 text-gray-700" dir="ltr">{formatPhone(r.phone)}</td>
                  <td data-label={t("cols.owner")} className="px-2 py-2.5">
                    {!r.ownerUserId && canAssign ? (
                      <QuickAssign id={r.id} people={activePeople} label={t("assignTo")} />
                    ) : (
                      <span className={`inline-flex rounded-[14px] px-2.5 py-0.5 text-xs ${r.ownerUserId ? "bg-[#F0FDFA] text-brand-dark" : "bg-orange-100 text-orange-800"}`}>
                        {r.ownerUserId ? (name.get(r.ownerUserId) ?? "—") : t("noOwner")}
                      </span>
                    )}
                  </td>
                  <td data-label={t("cols.line")} className="px-2 py-2.5 text-gray-600">{r.line ?? "—"}</td>
                  <td data-label={t("cols.tags")} className="px-2 py-2.5">
                    {r.tags.length > 0 && <span className="flex flex-wrap gap-1">
                      {r.tags.slice(0, 2).map((tg) => (
                        <span key={tg} className="rounded-md px-2 py-0.5 text-xs" style={tagColors(tg)}>{tg}</span>
                      ))}
                      {r.tags.length > 2 && <span className="text-xs text-subtle">+{r.tags.length - 2}</span>}
                    </span>}
                  </td>
                  <td data-label={t("cols.added")} className="px-2 py-2.5 text-gray-600">{dt.day(r.createdAt)}</td>
                  <td data-label={t("cols.last")} className="px-2 py-2.5 pe-4 text-gray-600">
                    {r.lastActivityAt && (
                      <span className="inline-flex items-center gap-1.5">
                        <Icon name="chat" size={14} />
                        {fmt.relativeTime(r.lastActivityAt)}
                      </span>
                    )}
                  </td>
                  {canStart && (
                    <td className="px-2 py-2.5 pe-4">
                      {(user.role !== "agent" || r.ownerUserId === user.id) && /^\d+$/.test(r.phone) && (
                        <NewChatButton contactId={r.id} name={r.name ?? formatPhone(r.phone)} label={t("newChat")} className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[10px] border border-line px-2.5 text-xs font-semibold text-brand hover:bg-brand-soft">
                          <Icon name="inbox" size={15} />
                          {t("newChat")}
                        </NewChatButton>
                      )}
                    </td>
                  )}
                </ClickRow>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center gap-3 border-t border-line-soft px-4 py-3 text-[13px] text-gray-600">
            <span>{t("range", { from: fmt.number(from), to: fmt.number(to), total: fmt.number(list.total) })}</span>
            <span className="flex-1" />
            {list.page > 1 ? (
              <Link href={link({ page: list.page - 1 })} className="flex h-8 items-center rounded-lg border border-line bg-surface px-3 text-foreground">{t("prev")}</Link>
            ) : (
              <span className="flex h-8 items-center rounded-lg border border-line px-3 text-gray-400">{t("prev")}</span>
            )}
            <span>{t("page", { page: fmt.number(list.page), pages: fmt.number(list.pages) })}</span>
            {list.page < list.pages ? (
              <Link href={link({ page: list.page + 1 })} className="flex h-8 items-center rounded-lg border border-line bg-surface px-3 text-foreground">{t("next")}</Link>
            ) : (
              <span className="flex h-8 items-center rounded-lg border border-line px-3 text-gray-400">{t("next")}</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
