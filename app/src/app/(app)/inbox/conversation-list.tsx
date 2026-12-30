"use client";
import { formatPhone } from "@/lib/ui/phone";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Icon } from "@/components/icons";
import { avatarColors, initialOf } from "@/lib/ui/avatar";
import { addCustomerAction, readAction, searchCustomersAction, starAction, syncGroupsAction } from "./actions";
import type { ThreadRow } from "@/lib/inbox/service";
import { ActionForm, inputCls } from "@/components/action-form";
import { PhoneInput } from "@/components/phone-input";

const tabs = ["unread", "all", "unassigned", "groups", "starred"] as const;
type Tab = (typeof tabs)[number] | "mine";

/** Conversation list from the design: search, tabs with counts, per-number filter, stars. */
export function ConversationList({ items, unread, userId, showTeam }: { items: ThreadRow[]; /** Customer messages nobody responsible has read. */ unread: number; userId: string; showTeam: boolean }) {
  const t = useTranslations("inbox");
  const fmt = useFormatter();
  const params = useParams<{ id?: string }>();
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [num, setNum] = useState<string | null>(null);
  const [, start] = useTransition();
  // Picking chats to mark read or unread; null = not picking. Holds customers, since a chat's newest channel can change.
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [pending, startMark] = useTransition();
  const [markError, setMarkError] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const router = useRouter();
  const [found, setFound] = useState<{ q: string; rows: Awaited<ReturnType<typeof searchCustomersAction>> } | null>(null);
  const numbers = useMemo(() => {
    const m = new Map<string, { label: string; status: string }>();
    // Live numbers get a chip each; past numbers (GoHighLevel log, removed numbers) share one.
    for (const c of items) for (const n of c.numbers) if (n.status !== "archive") m.set(n.id, { label: n.label, status: n.status });
    return [...m.entries()];
  }, [items]);
  const hasPast = items.some((c) => c.numbers.some((n) => n.status === "archive"));
  const counts = {
    unread,
    unassigned: items.filter((c) => !c.ownerUserId && !c.isGroup).length,
  };
  const needle = q.trim().toLowerCase();
  const shown = items.filter((c) => {
    if (tab === "unread" && c.unread === 0) return false;
    if (tab === "unassigned" && (c.ownerUserId || c.isGroup)) return false;
    // Groups show only in their own tab (owner, 2026-12-26).
    if (tab === "groups" ? !c.isGroup : c.isGroup) return false;
    if (tab === "starred" && !c.starred) return false;
    if (tab === "mine" && c.ownerUserId !== userId) return false;
    if (num && !c.numbers.some((n) => (num === "past" ? n.status === "archive" : n.id === num))) return false;
    if (needle && !(c.contactName ?? "").toLowerCase().includes(needle) && !c.contactPhone.includes(needle.replace(/\D/g, "") || "\u0000")) return false;
    return true;
  });
  // Grey the others only when the open chat is in the list, so there is always one clear row.
  const activeShown = !!params.id && shown.some((c) => c.legIds.includes(params.id!));
  const activeRow = useRef<HTMLLIElement>(null);
  useEffect(() => {
    activeRow.current?.scrollIntoView({ block: "nearest" });
  }, [params.id]);
  // Typing searches every customer on the server too (the list holds only recent chats).
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const id = setTimeout(() => {
      searchCustomersAction(term).then((rows) => setFound({ q: term, rows })).catch(() => undefined);
    }, 300);
    return () => clearTimeout(id);
  }, [q]);
  const searching = needle.length >= 2;
  const listed = new Set(shown.flatMap((c) => c.legIds));
  const others = searching && found?.q === q.trim() ? found.rows.filter((r) => !r.chatId || !listed.has(r.chatId)) : [];
  const nothing = searching && found?.q === q.trim() && shown.length === 0 && others.length === 0;
  const qDigits = q.replace(/\D/g, "");
  const markRead = (id: string, read: boolean) =>
    start(async () => {
      await readAction([id], read);
      if (!read && items.some((c) => c.id === id && c.legIds.includes(params.id ?? ""))) router.push("/inbox");
    });
  const chosen = picked ? shown.filter((c) => picked.has(c.contactId)) : [];
  const allChosen = shown.length > 0 && chosen.length === shown.length;
  const togglePick = (id: string) => setPicked((cur) => { const n = new Set(cur ?? []); if (!n.delete(id)) n.add(id); return n; });
  const markChosen = (read: boolean) =>
    startMark(async () => {
      const r = await readAction(chosen.map((c) => c.id), read).catch(() => ({ ok: false }));
      setMarkError(!r.ok);
      if (!r.ok) return;
      setPicked(null);
      // Left open, the chat would be read again at once.
      if (!read && chosen.some((c) => c.legIds.includes(params.id ?? ""))) router.push("/inbox");
    });
  const down = numbers.filter(([, n]) => n.status !== "connected" && n.status !== "archive");
  return (
    <>
      <div className="space-y-3 px-4 pt-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">{t("title")}</h1>
          <span className="flex gap-1.5">
          {!picked && shown.length > 0 && <button onClick={() => setPicked(new Set())} className="rounded-lg border border-line px-2.5 py-1 text-xs">{t("pickChats")}</button>}
          <button onClick={() => setTab(tab === "mine" ? "all" : "mine")} aria-pressed={tab === "mine"} className={`rounded-lg border px-2.5 py-1 text-xs ${tab === "mine" ? "border-brand bg-brand-soft text-brand-dark" : "border-line"}`}>
            {t("filters.mine")}
          </button>
          </span>
        </div>
        <label className="flex h-10 items-center gap-2 rounded-xl bg-line-soft px-3 text-subtle">
          <Icon name="search" size={16} />
          <span className="sr-only">{t("search")}</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className="flex-1 bg-transparent text-foreground outline-none" />
        </label>
      </div>
      <div role="tablist" className="mt-3 flex border-b border-line px-2">
        {tabs
          .filter((k) => k !== "unassigned" || showTeam)
          .map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap border-b-2 py-2.5 text-[13px] ${tab === k ? "border-brand font-semibold text-brand" : "border-transparent text-muted"}`}
            >
              {t(`filters.${k}`)}
              {k === "unread" && counts.unread > 0 && <span className="rounded-full bg-orange-700 px-1.5 text-[11px] font-bold text-white">{counts.unread}</span>}
              {k === "unassigned" && counts.unassigned > 0 && <span className="rounded-full bg-orange-100 px-1.5 text-[11px] font-bold text-orange-800">{counts.unassigned}</span>}
            </button>
          ))}
      </div>
      {(numbers.length > 1 || (numbers.length > 0 && hasPast)) && (
        <div className="flex flex-wrap gap-1.5 px-4 py-2 text-xs">
          <button onClick={() => setNum(null)} className={`rounded-lg px-2 py-1 ${num === null ? "bg-brand-soft text-brand-dark" : "bg-line-soft text-muted"}`}>
            {t("filters.all")}
          </button>
          {numbers.map(([id, n]) => (
            <button key={id} onClick={() => setNum(id)} className={`flex items-center gap-1 rounded-lg px-2 py-1 ${num === id ? "bg-brand-soft text-brand-dark" : "bg-line-soft text-muted"}`}>
              <span className={`h-2 w-2 rounded-full ${n.status === "connected" ? "bg-green-600" : n.status === "archive" ? "bg-gray-400" : "bg-red-600"}`} />
              {n.label}
            </button>
          ))}
          {hasPast && (
            <button onClick={() => setNum("past")} className={`flex items-center gap-1 rounded-lg px-2 py-1 ${num === "past" ? "bg-brand-soft text-brand-dark" : "bg-line-soft text-muted"}`}>
              <span className="h-2 w-2 rounded-full bg-gray-400" />
              {t("pastNumbers")}
            </button>
          )}
        </div>
      )}
      {down.length > 0 && (
        <p className="mx-4 mb-2 flex items-center gap-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-800">
          <span className="h-2 w-2 rounded-full bg-red-600" />
          {t("numberDown")}: {down.map(([, n]) => n.label).join("، ")}
        </p>
      )}
      {picked && (
        <div role="toolbar" aria-label={t("pickChats")} className="flex flex-wrap items-center gap-1.5 border-b border-line bg-brand-soft px-4 py-2 text-xs">
          <label className="flex cursor-pointer items-center gap-1.5 font-semibold">
            <input type="checkbox" checked={allChosen} onChange={() => setPicked(allChosen ? new Set() : new Set(shown.map((c) => c.contactId)))} className="h-4 w-4 accent-brand" />
            {t("pickAll", { n: shown.length })}
          </label>
          <span className="ms-auto tabular-nums text-muted">{t("pickedChats", { n: chosen.length })}</span>
          <span className="flex w-full gap-1.5">
            <button disabled={pending || !chosen.some((c) => c.unread > 0)} onClick={() => markChosen(true)} className="flex h-8 items-center gap-1 rounded-lg bg-brand px-2.5 font-semibold text-brand-ink disabled:opacity-40">
              <Icon name="check" size={14} />
              {t("markRead")}
            </button>
            <button disabled={pending || !chosen.some((c) => c.unread === 0)} onClick={() => markChosen(false)} className="h-8 rounded-lg border border-line bg-surface px-2.5 disabled:opacity-40">{t("markUnread")}</button>
            <button disabled={pending} onClick={() => { setPicked(null); setMarkError(false); }} className="ms-auto h-8 rounded-lg px-2 text-muted">{t("cancel")}</button>
          </span>
          {markError && <p role="alert" className="w-full text-danger">{t("markFailed")}</p>}
        </div>
      )}
      {tab === "groups" && (
        <div className="flex items-center justify-between gap-2 px-4 py-1.5 text-xs text-muted">
          <span>{t("groupsHelp")}</span>
          <button disabled={syncing} onClick={() => start(async () => { setSyncing(true); const r = await syncGroupsAction(); setSyncing(false); setSyncMsg(r.ok ? t("groupsSynced", { n: r.count ?? 0 }) : r.error); router.refresh(); })} className="shrink-0 rounded-lg px-2 py-1 font-semibold text-brand hover:bg-brand-soft disabled:opacity-50">
            {syncing ? "…" : t("groupsSync")}
          </button>
        </div>
      )}
      {tab === "groups" && syncMsg && <p role="status" className="px-4 pb-1 text-xs text-emerald-700">{syncMsg}</p>}
      <ul className="relative flex-1 overflow-y-auto">
        {shown.length === 0 && !searching && <li className="p-4 text-sm text-muted">{t("empty")}</li>}
        {shown.map((c) => {
          const active = !!params.id && c.legIds.includes(params.id);
          // With a chat open, the others step back (grey) so the agent sees at a glance which customer they are writing to.
          const dim = activeShown && !active;
          const name = c.contactName ?? (c.isGroup ? t("group") : `+${c.contactPhone}`);
          return (
            <li key={c.contactId} ref={active ? activeRow : undefined} className="relative">
              <Link
                href={`/inbox/${c.id}`}
                onClick={picked ? (e) => { e.preventDefault(); togglePick(c.contactId); } : undefined}
                aria-current={active ? "page" : undefined}
                className={`${picked?.has(c.contactId) ? "!bg-brand-soft" : ""} relative flex gap-3 border-t border-line-soft px-4 py-3 transition-colors ${active ? "bg-brand-soft shadow-[inset_0_0_0_1px_var(--brand-tint)]" : dim ? "bg-[#F3F4F6] text-gray-500 hover:bg-[#ECEEF1] hover:text-foreground focus-visible:text-foreground" : "hover:bg-background"}`}>
                {picked && <input type="checkbox" aria-label={name} checked={picked.has(c.contactId)} onChange={() => togglePick(c.contactId)} onClick={(e) => e.stopPropagation()} className="h-4 w-4 shrink-0 self-center accent-brand" />}
                {active && <span aria-hidden="true" className="absolute inset-y-0 start-0 w-1 bg-brand" />}
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[15px] font-semibold ${dim ? "opacity-60 grayscale" : ""} ${active ? "ring-2 ring-brand ring-offset-2 ring-offset-brand-soft" : ""}`} style={avatarColors(c.contactPhone)}>
                  {c.isGroup ? <Icon name="contacts" size={20} /> : initialOf(c.contactName)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex justify-between gap-2">
                    <span className={`truncate ${active ? "font-bold text-brand" : dim ? "font-medium" : "font-semibold"}`}>{c.contactName ?? (c.isGroup ? t("group") : <bdi dir="ltr">{formatPhone(c.contactPhone)}</bdi>)}</span>
                    {c.lastMessageAt && <span className={`shrink-0 text-xs ${c.unread ? "text-green-700" : "text-subtle"}`}>{fmt.relativeTime(new Date(c.lastMessageAt))}</span>}
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] text-subtle">{c.lastBody ?? (c.lastKind && c.lastKind !== "text" ? t(`media.${c.lastKind}` as "media.image") : "")}</span>
                    {c.unread > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-green-600 px-1.5 text-[11px] font-bold text-white">{c.unread}</span>}
                  </span>
                  <span className="flex items-center gap-1.5 pe-6 text-[11px]">
                    <span className="flex min-w-0 items-center gap-1 rounded-md bg-line-soft px-2 py-0.5 text-muted" title={c.numbers.map((n) => n.label).join("، ")}>
                      {c.numbers.some((n) => n.type === "email") && <Icon name="mail" size={11} />}
                      <span className="truncate">{c.numberLabel}</span>
                      {c.numbers.length > 1 && <span dir="ltr" className="font-semibold">+{c.numbers.length - 1}</span>}
                    </span>
                    {c.isGroup && <span className="rounded-md bg-sky-100 px-2 py-0.5 text-sky-800">{t("group")}</span>}
                    {!c.ownerUserId && !c.isGroup && <span className="rounded-md bg-orange-100 px-2 py-0.5 text-orange-800">{t("filters.unassigned")}</span>}
                  </span>
                </span>
              </Link>
              {!picked && <>
              <button
                aria-label={`${c.unread > 0 ? t("markRead") : t("markUnread")}: ${name}`}
                title={c.unread > 0 ? t("markRead") : t("markUnread")}
                onClick={() => markRead(c.id, c.unread > 0 ? true : false)}
                className="absolute bottom-2.5 end-10 rounded p-1 text-gray-400 hover:text-brand"
              >
                {c.unread > 0 ? (
                  <Icon name="check" size={16} />
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="5" fill="currentColor" /></svg>
                )}
              </button>
              <button
                aria-label={`${c.starred ? t("unstar") : t("star")}: ${name}`}
                aria-pressed={c.starred}
                onClick={() => start(() => void starAction(c.id))}
                className={`absolute bottom-2.5 end-3 rounded p-1 ${c.starred ? "text-amber-500" : "text-gray-400 hover:text-gray-600"}`}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill={c.starred ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" aria-hidden="true">
                  <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z" />
                </svg>
              </button>
              </>}
            </li>
          );
        })}
        {others.length > 0 && (
          <>
            <li className="border-t border-line-soft bg-background px-4 py-1.5 text-xs font-semibold text-muted">{t("otherCustomers")}</li>
            {others.map((r) => (
              <li key={r.id}>
                {/* A plain link: the start route may open a new chat, so it is not prefetched. */}
                <a href={r.chatId ? `/inbox/${r.chatId}` : `/inbox/start/${r.id}`} className="flex items-center gap-3 border-t border-line-soft px-4 py-2.5 hover:bg-background">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold" style={avatarColors(r.phone)}>{initialOf(r.name)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{r.name ?? <bdi dir="ltr">{formatPhone(r.phone)}</bdi>}</span>
                    <bdi dir="ltr" className="text-xs text-subtle">{formatPhone(r.phone)}</bdi>
                  </span>
                  <span className="text-xs text-brand">{r.chatId ? t("openChat") : t("startChat")}</span>
                </a>
              </li>
            ))}
          </>
        )}
        {nothing && (
          <li className="border-t border-line-soft p-4">
            <p className="mb-3 text-sm text-muted">{t("notFound", { q: q.trim() })}</p>
            <ActionForm action={addCustomerAction} key={q} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border border-line p-3">
              <span className="text-sm font-semibold">{t("addCustomer")}</span>
              <PhoneInput name="phone" required label={t("addPhone")} defaultValue={qDigits.length >= 6 ? qDigits : undefined} />
              <input name="name" defaultValue={qDigits.length >= 6 ? "" : q.trim()} placeholder={t("addName")} aria-label={t("addName")} className={inputCls} />
              <button className="h-10 rounded-[10px] bg-brand text-sm font-semibold text-brand-ink">{t("addAndChat")}</button>
            </ActionForm>
          </li>
        )}
      </ul>
    </>
  );
}
