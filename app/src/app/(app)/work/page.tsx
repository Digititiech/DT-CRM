import { NavSelect } from "@/components/nav-select";
import { getCurrency, getDates } from "@/lib/dates-server";
import { currencySign } from "@/lib/finance/money";
import { DateInput } from "@/components/date-input";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { abilities, requireFeature } from "@/lib/guard";
import { listTypes, userNames } from "@/lib/work/service";
import { boardView, openCountsByType, type BoardQuery } from "@/lib/work/board";
import type { FieldDef } from "@/lib/work/defaults";
import { fieldText } from "@/components/fields/field-inputs";
import { Icon } from "@/components/icons";
import { formatPhone } from "@/lib/ui/phone";
import { nowMs } from "@/lib/ui/time";
import { Board, type Card, type Column } from "./board";
import { CardPanel } from "./card-panel";
import { newTodayByType } from "@/lib/work/fresh";
import { AutoFilter } from "@/components/auto-filter";
import { ClickRow } from "@/components/click-row";
import { CardBulkBar, PickAllCards, PickCard } from "./bulk-bar";

const DOTS = ["#3B82F6", "#14B8A6", "#F59E0B", "#8B5CF6", "#EC4899", "#10B981", "#6366F1", "#EF4444"];

/** Work boards from the approved design: type tabs, filters, Kanban or list. */
export default async function Work({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await requireFeature("work");
  const a = actorOf(user);
  const ab = abilities(user);
  const t = await getTranslations("work.board");
  const dt = await getDates();
  const tw = await getTranslations("work");
  const locale = await getLocale();
  const fmt = await getFormatter();
  const types = await listTypes(a);
  const keep = new URLSearchParams(Object.entries(sp).filter(([k, v]) => k !== "card" && v) as [string, string][]);
  const cardHref = (cid: string) => `/work?${new URLSearchParams([...keep, ["card", cid]])}`;
  const closeHref = `/work${keep.size ? `?${keep}` : ""}`;
  const typeKey = sp.type && types.some((x) => x.key === sp.type) ? sp.type : types[0]?.key;
  if (!typeKey) return <div className="p-8 text-muted">{t("noItems")}</div>;
  const q: BoardQuery = {
    typeKey,
    assignee: sp.assignee || (sp.mine === "1" ? "me" : null),
    status: (["won", "lost", "abandoned", "closed", "all"].includes(sp.status ?? "") ? sp.status : "open") as BoardQuery["status"],
    q: sp.q ?? "",
    sort: sp.sort === "created" ? "created" : "activity",
    from: sp.from || null,
    to: sp.to || null,
    dateBy: sp.dateBy === "activity" ? "activity" : "created",
    archived: sp.archived === "1",
  };
  const list = sp.view === "list";
  const [{ type, money, items, totals, matching }, counts, users, fresh] = await Promise.all([boardView(a, q), openCountsByType(a), userNames(a), newTodayByType(a)]);
  const highlight = sp.fresh === "1";
  const name = new Map(users.map((u) => [u.id, u.name]));
  const label = (ar: string, en: string) => (locale === "en" ? en : ar);
  const cur = await getCurrency();
  const amountText = (n: number) => `${fmt.number(n, { maximumFractionDigits: 0 })} ${currencySign(cur, locale)}`;
  const chipFields = (type.fields as FieldDef[]).filter((f) => f.type === "select").slice(0, 2);
  const now = nowMs();
  const cards: Card[] = items.map((i) => {
    const d = i.data as Record<string, unknown>;
    const lastMs = (i.lastActivityAt ?? i.createdAt).getTime();
    return {
      id: i.id,
      ref: i.ref,
      stage: i.stage,
      title: i.title || i.contactName || formatPhone(i.contactPhone),
      chips: chipFields.map((f) => fieldText(f, d[f.key], locale, dt.format, cur)).filter(Boolean) as string[],
      assignee: i.assigneeUserId ? (name.get(i.assigneeUserId) ?? "") : "",
      assigneeId: i.assigneeUserId,
      amount: money && i.amount ? amountText(i.amount) : null,
      lateDays: i.status === "open" ? Math.floor((now - lastMs) / 864e5) : 0,
      ago: fmt.relativeTime(new Date(lastMs)),
      tasks: i.openTasks,
      files: i.files,
      chatId: i.chat?.id ?? null,
      unread: i.chat?.unread ?? 0,
      contactId: i.contactId,
      fresh: i.createdAt >= fresh.since,
      status: i.status,
    };
  });
  const columns: Column[] = type.stages.map((st, n) => ({ key: st.key, name: label(st.nameAr, st.nameEn), dot: DOTS[n % DOTS.length], total: money ? amountText(totals.get(st.key) ?? 0) : null }));
  const params = (over: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const cur: Record<string, string | null | undefined> = { fresh: highlight ? "1" : null, type: typeKey, assignee: q.assignee, status: q.status !== "open" ? q.status : null, q: q.q, sort: q.sort === "created" ? "created" : null, view: list ? "list" : null, from: q.from, to: q.to, dateBy: q.dateBy === "activity" ? "activity" : null, archived: q.archived ? "1" : null, ...over };
    for (const [k, v] of Object.entries(cur)) if (v) p.set(k, v);
    return `/work?${p.toString()}`;
  };
  const sel = "h-9 rounded-[10px] border border-line bg-surface px-2 text-[13px]";
  const totalOpen = counts.get(type.id) ?? 0;

  return (
    <div className="flex min-h-screen min-w-0 flex-col">
      <header className="flex flex-col gap-3 border-b border-line bg-surface px-4 pt-[18px] md:px-7">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[22px] font-bold">{t("title")}</h1>
          <span className="text-[13px] text-gray-500">{t("openCount", { n: fmt.number(totalOpen) })}</span>
          <span className="flex-1" />
          <div role="group" aria-label={`${t("boardView")} / ${t("listView")}`} className="flex rounded-[10px] border border-line p-0.5">
            <Link href={params({ view: null })} aria-pressed={!list} aria-label={t("boardView")} className={`flex h-8 w-9 items-center justify-center rounded-lg ${!list ? "bg-brand-soft text-brand" : "text-gray-500"}`}><Icon name="work" size={18} /></Link>
            <Link href={params({ view: "list" })} aria-pressed={list} aria-label={t("listView")} className={`flex h-8 w-9 items-center justify-center rounded-lg ${list ? "bg-brand-soft text-brand" : "text-gray-500"}`}><Icon name="filter" size={18} /></Link>
          </div>
          {ab.can("contacts", "write") && (
            <Link href="/contacts" title={t("newHelp")} className="flex h-10 items-center gap-1.5 rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink">
              <Icon name="plus" size={16} />
              {t("new")}
            </Link>
          )}
        </div>
        {types.length > 3 && (
          <NavSelect
            label={t("title")}
            className="mb-3 md:hidden"
            value={params({ type: typeKey, q: null })}
            options={types.map((ty) => ({ href: params({ type: ty.key, q: null }), label: `${label(ty.nameAr, ty.nameEn)} (${fmt.number(counts.get(ty.id) ?? 0)})${(fresh.byTypeId.get(ty.id) ?? 0) > 0 ? ` · ${t("newToday", { n: fresh.byTypeId.get(ty.id)! })}` : ""}` }))}
          />
        )}
        <nav aria-label={t("title")} className={`flex-wrap gap-x-1 ${types.length > 3 ? "hidden md:flex" : "flex"}`}>
          {types.map((ty) => {
            const on = ty.key === typeKey;
            return (
              <Link key={ty.key} href={params({ type: ty.key, q: null })} aria-current={on ? "page" : undefined} className={`flex h-[42px] items-center gap-2 whitespace-nowrap border-b-2 px-3.5 text-sm ${on ? "border-brand font-semibold text-brand" : "border-transparent text-gray-600 hover:text-foreground"}`}>
                {label(ty.nameAr, ty.nameEn)}
                <span className={`rounded-[10px] px-2 text-xs ${on ? "bg-teal-100 text-brand-dark" : "bg-line-soft text-gray-600"}`}>{fmt.number(counts.get(ty.id) ?? 0)}</span>
                {(fresh.byTypeId.get(ty.id) ?? 0) > 0 && (
                  <span title={t("newTodayTitle")} className="fresh-badge rounded-[10px] bg-amber-400 px-2 text-xs font-bold text-amber-950">
                    {t("newToday", { n: fresh.byTypeId.get(ty.id)! })}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </header>

      <AutoFilter path="/work" className="flex flex-wrap items-center gap-2 px-4 pt-4 md:px-7">
        <input type="hidden" name="type" value={typeKey} />
        {list && <input type="hidden" name="view" value="list" />}
        <label className="sr-only" htmlFor="b-assignee">{t("assignee")}</label>
        <select id="b-assignee" name="assignee" defaultValue={q.assignee ?? ""} className={sel}>
          <option value="">{t("assignee")}: {t("anyone")}</option>
          <option value="me">{t("assignee")}: {t("me")}</option>
          <option value="none">{t("assignee")}: {t("nobody")}</option>
          {users.filter((u) => u.active).map((u) => (
            <option key={u.id} value={u.id}>{t("assignee")}: {u.name}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="b-status">{t("cols.status")}</label>
        <select id="b-status" name="status" defaultValue={q.status === "open" ? "" : q.status} className={sel}>
          <option value="">{t("status")}: {tw("statuses.open")}</option>
          {type.rules.statuses.filter((x) => x !== "open").map((x) => <option key={x} value={x}>{t("status")}: {tw(`statuses.${x}`)}</option>)}
          <option value="closed">{t("status")}: {t("closedAll")}</option>
          <option value="all">{t("status")}: {t("allStatuses")}</option>
        </select>
        <fieldset className="flex max-w-full flex-wrap items-center gap-1.5 rounded-[10px] border border-line bg-surface px-2 text-[13px]">
          <legend className="sr-only">{t("dateRange")}</legend>
          <select name="dateBy" defaultValue={q.dateBy === "activity" ? "activity" : ""} aria-label={t("dateBy")} className="h-8 bg-transparent">
            <option value="">{t("byCreated")}</option>
            <option value="activity">{t("byActivity")}</option>
          </select>
          <span className="text-muted">{t("from")}</span>
          <DateInput name="from" defaultValue={q.from ?? ""} label={t("from")} />
          <span className="text-muted">{t("to")}</span>
          <DateInput name="to" defaultValue={q.to ?? ""} label={t("to")} />
        </fieldset>
        <label className="flex h-9 items-center gap-1.5 rounded-[10px] border border-line bg-surface px-2.5 text-[13px]">
          <input type="checkbox" name="archived" value="1" defaultChecked={q.archived} />
          {t("archivedOnly")}
        </label>
        <label className="sr-only" htmlFor="b-sort">{t("sortActivity")}</label>
        <select id="b-sort" name="sort" defaultValue={q.sort === "created" ? "created" : ""} className={sel}>
          <option value="">{t("sortActivity")}</option>
          <option value="created">{t("sortCreated")}</option>
        </select>
        <span className="flex-1" />
        <label className="flex h-9 w-full items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-[13px] text-subtle sm:w-[260px]">
          <Icon name="search" size={15} />
          <span className="sr-only">{t("search")}</span>
          <input name="q" defaultValue={q.q} placeholder={t("search")} className="flex-1 bg-transparent text-foreground outline-none" />
        </label>
        {(q.from || q.to || q.status !== "open" || q.archived || q.assignee || q.q) && (
          <Link href={params({ status: null, from: null, to: null, dateBy: null, archived: null, assignee: null, q: null })} className="text-[13px] text-muted underline">{t("clearFilters")}</Link>
        )}
      </AutoFilter>
      <div className="px-4 pb-3 pt-2 md:px-7">
        <CardBulkBar
          exportHref={`/api/work/export?${new URLSearchParams(Object.entries({ type: typeKey, assignee: q.assignee ?? "", status: q.status ?? "open", q: q.q ?? "", from: q.from ?? "", to: q.to ?? "", dateBy: q.dateBy ?? "", archived: q.archived ? "1" : "" }).filter(([, v]) => v))}`}
          stages={columns.map((c) => ({ key: c.key, name: c.name }))}
          people={users.filter((u) => u.active).map((u) => ({ id: u.id, name: u.name }))}
          lostReasons={type.rules.lostReasons ?? []}
          abandonedReasons={type.rules.abandonedReasons ?? []}
          statuses={type.rules.statuses}
          archived={!!q.archived}
          filter={q}
          total={matching}
          can={{ write: ab.can("work", "write"), assign: user.role === "admin" || ab.extra("work", "reassign"), close: user.role === "admin" || ab.extra("work", "close"), export: user.role === "admin" || ab.extra("work", "export"), delete: user.role === "admin" }}
        />
      </div>

      {!list ? (
        <Board highlight={highlight} columns={columns} cards={cards.map((c) => ({ ...c, href: cardHref(c.id) }))} canMove={ab.can("work", "write")} canChat={ab.can("inbox")} canPick={ab.can("work", "write")} canReassign={user.role === "admin" || ab.extra("work", "reassign")} people={users.filter((u) => u.active).map((u) => ({ id: u.id, name: u.name }))} />
      ) : (
        <div className="px-4 pb-6 md:px-7">
          <div className="overflow-x-auto rounded-[14px] border border-line bg-surface">
            <table className="stack w-full text-[13px] md:min-w-[860px]">
              <thead className={ab.can("work", "write") ? "stack-pickall" : undefined}>
                <tr className="bg-[#F9FAFB] text-xs text-gray-600">
                  {ab.can("work", "write") && <th scope="col" data-label={t("pickAll")} className="w-9 ps-3"><PickAllCards label={t("pickAll")} /></th>}
                  {(["ref", "customer", "stage", "assignee", ...(money ? ["amount"] : []), "status", "last"] as const).map((c) => (
                    <th key={c} scope="col" className="px-3 py-3 text-start font-semibold">{t(`cols.${c}` as "cols.ref")}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {cards.length === 0 && (
                  <tr><td colSpan={9} className="p-8 text-center text-muted">{t("noItems")}</td></tr>
                )}
                {cards.map((c, i) => (
                  <ClickRow key={c.id} href={cardHref(c.id)} className={`border-t ${c.status === "lost" ? "border-red-100 bg-red-50 text-red-900 hover:bg-red-100" : "border-line-soft hover:bg-background"}`}>
                    {ab.can("work", "write") && <td className="stack-pick ps-3"><PickCard id={c.id} label={t("pickCard", { ref: c.ref })} /></td>}
                    <td className="stack-main px-3 py-2.5" dir="ltr"><Link href={cardHref(c.id)} scroll={false}>#{c.ref}</Link></td>
                    <td className="px-3 py-2.5 font-medium"><Link href={cardHref(c.id)} scroll={false} className="text-foreground">{c.title}</Link></td>
                    <td data-label={t("cols.stage")} className="px-3 py-2.5">{columns.find((x) => x.key === c.stage)?.name ?? c.stage}</td>
                    <td data-label={t("cols.assignee")} className="px-3 py-2.5">{c.assignee || <span className="text-orange-700">{t("nobody")}</span>}</td>
                    {money && <td data-label={t("cols.amount")} className="px-3 py-2.5">{c.amount ?? "—"}</td>}
                    <td data-label={t("cols.status")} className="px-3 py-2.5">{c.status === "lost" ? <span className="rounded-md bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">{tw("statuses.lost")}</span> : tw(`statuses.${items[i].status}`)}</td>
                    <td data-label={t("cols.last")} className={`px-3 py-2.5 ${c.lateDays >= 3 ? "text-amber-700" : "text-gray-600"}`}>{c.lateDays >= 3 ? t("late", { n: c.lateDays }) : c.ago}</td>
                  </ClickRow>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {sp.card && <CardPanel id={sp.card} user={user} closeHref={closeHref} />}
    </div>
  );
}
