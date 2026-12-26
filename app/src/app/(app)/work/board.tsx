"use client";
import Link from "next/link";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { avatarColors, initialOf } from "@/lib/ui/avatar";
import { moveAction, reassignCardAction } from "./actions";

export type Card = {
  id: string;
  ref: number;
  stage: string;
  title: string;
  chips: string[];
  assignee: string;
  assigneeId: string | null;
  amount: string | null;
  lateDays: number;
  ago: string;
  tasks: number;
  files: number;
  /** Opens the card's side panel on the board. */
  href?: string;
  /** The customer's newest chat, opened straight from the card. */
  chatId?: string | null;
  unread?: number;
  contactId?: string;
  /** Created today. */
  fresh?: boolean;
  /** open | won | lost | abandoned: lost cards are shown in red. */
  status?: string;
};
export type Column = { key: string; name: string; dot: string; total: string | null };

/** Kanban from the design. Native drag and drop (mouse) plus a stage menu on each card (keyboard/touch). */
export function Board({ columns, cards, canMove, canReassign = false, canChat = true, canPick = false, people = [], highlight = false }: { columns: Column[]; cards: Card[]; canMove: boolean; canReassign?: boolean; canChat?: boolean; canPick?: boolean; people?: { id: string; name: string }[]; highlight?: boolean }) {
  const t = useTranslations("work.board");
  const router = useRouter();
  const [, start] = useTransition();
  const [over, setOver] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [view, move] = useOptimistic(cards, (state, m: { id: string; stage?: string; assigneeId?: string | null; assignee?: string }) => state.map((c) => (c.id === m.id ? { ...c, ...m } : c)));
  const [picking, setPicking] = useState<string | null>(null);
  // Arriving from home's "new today": bring the first new card into view.
  useEffect(() => {
    if (highlight) document.querySelector("[data-fresh='1']")?.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
  }, [highlight]);
  const [pq, setPq] = useState("");
  const doReassign = (id: string, userId: string | null) =>
    start(async () => {
      setPicking(null);
      const who = people.find((p) => p.id === userId)?.name ?? "";
      move({ id, assigneeId: userId, assignee: who });
      const r = await reassignCardAction(id, userId);
      setMsg(r.ok ? t("reassigned", { name: who || t("nobody") }) : t("reassignFailed"));
    });
  const doMove = (id: string, stage: string) =>
    start(async () => {
      move({ id, stage });
      const r = await moveAction(id, stage);
      setMsg(r.ok ? t("moved", { stage: columns.find((c) => c.key === stage)?.name ?? stage }) : t("moveFailed"));
    });
  return (
    <>
      <p role="status" aria-live="polite" className="sr-only">{msg}</p>
      <div className="flex flex-1 items-start gap-3.5 overflow-x-auto px-4 pb-6 md:px-7">
        {columns.map((col) => {
          const list = view.filter((c) => c.stage === col.key);
          return (
            <section
              key={col.key}
              aria-label={col.name}
              className={`flex max-h-[calc(100vh-220px)] w-[290px] shrink-0 flex-col gap-2.5 rounded-[14px] p-2.5 ${over === col.key ? "bg-teal-50 ring-2 ring-brand/40" : "bg-[#EEF0F3]"}`}
              onDragOver={(e) => {
                if (!canMove) return;
                e.preventDefault();
                setOver(col.key);
              }}
              onDragLeave={() => setOver((o) => (o === col.key ? null : o))}
              onDrop={(e) => {
                setOver(null);
                const id = e.dataTransfer.getData("text/plain");
                if (id && canMove) doMove(id, col.key);
              }}
            >
              <div className="flex items-center gap-2 px-1.5 pt-1">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: col.dot }} />
                <div className="flex flex-1 flex-col">
                  <h2 className="text-sm font-bold">{col.name}</h2>
                  <span className="text-xs text-gray-600">
                    {t("colCount", { n: list.length })}
                    {col.total && ` · ${col.total}`}
                  </span>
                </div>
              </div>
              <ul className="flex flex-col gap-2.5 overflow-y-auto">
                {list.map((c) => (
                  <li
                    key={c.id}
                    draggable={canMove}
                    data-fresh={c.fresh ? "1" : undefined}
                    onDragStart={(e) => e.dataTransfer.setData("text/plain", c.id)}
                    // A click anywhere on the card opens it; its buttons, links and boxes keep their own job.
                    onClick={(e) => {
                      if ((e.target as HTMLElement).closest("a,button,input,select,summary,label,[role=listbox],[role=option]")) return;
                      router.push(c.href ?? `/work/item/${c.id}`, { scroll: false });
                    }}
                    className={`group rounded-xl border bg-surface p-3 shadow-[0_1px_2px_rgba(0,0,0,.04)] cursor-pointer hover:border-brand/50 ${canMove ? "active:cursor-grabbing" : ""} ${c.status === "lost" ? "lost-card" : c.lateDays >= 3 ? "border-amber-300" : "border-line"} ${highlight && c.fresh ? "fresh-card" : ""}`}
                  >
                    <div className="flex items-center justify-between text-xs text-gray-500">
                      <span className="flex items-center gap-1.5">
                        {canPick && (
                          <input
                            type="checkbox"
                            data-cardpick
                            value={c.id}
                            draggable={false}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => document.dispatchEvent(new Event("cardpick-change"))}
                            aria-label={t("pickCard", { ref: c.ref })}
                            className="h-4 w-4 accent-[var(--brand)]"
                          />
                        )}
                        <span dir="ltr">#{c.ref}</span>
                        {c.fresh && <span className="rounded-md bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-900">{t("newChip")}</span>}
                        {c.status === "lost" && <span className="rounded-md bg-red-600 px-1.5 text-[11px] font-semibold text-white">{t("lostChip")}</span>}
                      </span>
                      <span className="flex items-center gap-2">
                        {c.lateDays >= 3 ? (
                          <span className="flex items-center gap-1 font-semibold text-amber-700">
                            <Icon name="clock" size={13} />
                            {t("late", { n: c.lateDays })}
                          </span>
                        ) : (
                          <span>{c.ago}</span>
                        )}
                        {canChat && c.contactId && (
                          // A plain link: the route opens (or starts) the customer's chat, so it must not be prefetched.
                          <a
                            href={`/inbox/start/${c.contactId}`}
                            draggable={false}
                            onClick={(e) => e.stopPropagation()}
                            title={t("openChat")}
                            aria-label={`${t("openChat")}: ${c.title}`}
                            className="relative flex h-8 w-8 items-center justify-center rounded-full bg-[#25D366] text-white shadow-sm hover:bg-[#1DA851] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                          >
                            <Icon name="chat" size={16} />
                            {(c.unread ?? 0) > 0 && <span className="absolute -end-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white ring-2 ring-surface">{c.unread}</span>}
                          </a>
                        )}
                      </span>
                    </div>
                    <Link href={c.href ?? `/work/item/${c.id}`} scroll={false} className={`mt-1 block text-[15px] font-semibold hover:text-brand ${c.status === "lost" ? "text-red-900" : "text-foreground"}`}>{c.title}</Link>
                    {c.chips.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {c.chips.map((x) => (
                          <span key={x} className="rounded-md bg-line-soft px-2 py-0.5 text-xs text-gray-700">{x}</span>
                        ))}
                      </div>
                    )}
                    <div className="mt-2 flex items-center justify-between">
                      <div className="relative">
                        {(() => {
                          const who = c.assignee ? (
                            <>
                              <span className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold" style={avatarColors(c.assignee)}>{initialOf(c.assignee)}</span>
                              {c.assignee}
                            </>
                          ) : (
                            <span className="rounded bg-orange-100 px-1.5 text-orange-800">{t("nobody")}</span>
                          );
                          return canReassign ? (
                            <button
                              type="button"
                              aria-haspopup="listbox"
                              aria-expanded={picking === c.id}
                              aria-label={`${t("changeAssignee")}: ${c.title}`}
                              onClick={() => {
                                setPq("");
                                setPicking(picking === c.id ? null : c.id);
                              }}
                              className="-mx-1 flex items-center gap-1.5 rounded-lg px-1 py-0.5 text-xs text-gray-700 hover:bg-brand-soft"
                            >
                              {who}
                              <Icon name="chevron" size={12} />
                            </button>
                          ) : (
                            <div className="flex items-center gap-1.5 text-xs text-gray-700">{who}</div>
                          );
                        })()}
                        {picking === c.id && (
                          <div className="absolute start-0 top-full z-30 mt-1 flex max-h-72 w-56 flex-col rounded-xl border border-line bg-surface p-1.5 shadow-xl">
                            <input autoFocus value={pq} onChange={(e) => setPq(e.target.value)} placeholder={t("searchPeople")} aria-label={t("searchPeople")} className="mb-1 h-8 rounded-lg border border-line px-2 text-sm outline-none" />
                            <ul role="listbox" aria-label={t("changeAssignee")} className="overflow-y-auto">
                              {people.filter((p) => p.name.toLowerCase().includes(pq.toLowerCase())).map((p) => (
                                <li key={p.id} role="option" aria-selected={p.id === c.assigneeId}>
                                  <button type="button" onClick={() => doReassign(c.id, p.id)} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm hover:bg-brand-soft ${p.id === c.assigneeId ? "font-semibold text-brand" : ""}`}>
                                    <span className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold" style={avatarColors(p.name)}>{initialOf(p.name)}</span>
                                    {p.name}
                                  </button>
                                </li>
                              ))}
                              {c.assigneeId && (
                                <li role="option" aria-selected={false}>
                                  <button type="button" onClick={() => doReassign(c.id, null)} className="w-full rounded-lg px-2 py-1.5 text-start text-sm text-orange-800 hover:bg-orange-50">{t("unassign")}</button>
                                </li>
                              )}
                            </ul>
                          </div>
                        )}
                      </div>
                      {c.amount && <span className="text-xs font-semibold text-gray-700">{c.amount}</span>}
                    </div>
                    <div className="mt-2 flex items-center gap-3 border-t border-line-soft pt-2 text-xs text-gray-500">
                      <span title={t("tasks")} className="flex items-center gap-1"><Icon name="tasks" size={14} />{c.tasks}</span>
                      <span title={t("files")} className="flex items-center gap-1"><Icon name="clip" size={14} />{c.files}</span>
                      {canMove && (
                        <select
                          aria-label={`${c.title}: ${t("cols.stage")}`}
                          value={c.stage}
                          onChange={(e) => doMove(c.id, e.target.value)}
                          className="ms-auto max-w-[120px] rounded border-0 bg-transparent text-xs text-gray-500 opacity-60 focus:opacity-100 group-hover:opacity-100"
                        >
                          {columns.map((s) => (
                            <option key={s.key} value={s.key}>{s.name}</option>
                          ))}
                        </select>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
