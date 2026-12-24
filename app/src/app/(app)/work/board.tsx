"use client";
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";
import { avatarColors, initialOf } from "@/lib/ui/avatar";
import { moveAction } from "./actions";

export type Card = {
  id: string;
  ref: number;
  stage: string;
  title: string;
  chips: string[];
  assignee: string;
  amount: string | null;
  lateDays: number;
  ago: string;
  tasks: number;
  files: number;
};
export type Column = { key: string; name: string; dot: string; total: string | null };

/** Kanban from the design. Native drag and drop (mouse) plus a stage menu on each card (keyboard/touch). */
export function Board({ columns, cards, canMove }: { columns: Column[]; cards: Card[]; canMove: boolean }) {
  const t = useTranslations("work.board");
  const [, start] = useTransition();
  const [over, setOver] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [view, move] = useOptimistic(cards, (state, m: { id: string; stage: string }) => state.map((c) => (c.id === m.id ? { ...c, stage: m.stage } : c)));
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
                    onDragStart={(e) => e.dataTransfer.setData("text/plain", c.id)}
                    className={`group rounded-xl border bg-surface p-3 shadow-[0_1px_2px_rgba(0,0,0,.04)] ${canMove ? "cursor-grab active:cursor-grabbing" : ""} ${c.lateDays >= 3 ? "border-amber-300" : "border-line"}`}
                  >
                    <div className="flex items-center justify-between text-xs text-gray-500">
                      <span dir="ltr">#{c.ref}</span>
                      {c.lateDays >= 3 ? (
                        <span className="flex items-center gap-1 font-semibold text-amber-700">
                          <Icon name="clock" size={13} />
                          {t("late", { n: c.lateDays })}
                        </span>
                      ) : (
                        <span>{c.ago}</span>
                      )}
                    </div>
                    <Link href={`/work/item/${c.id}`} className="mt-1 block text-[15px] font-semibold text-foreground hover:text-brand">{c.title}</Link>
                    {c.chips.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {c.chips.map((x) => (
                          <span key={x} className="rounded-md bg-line-soft px-2 py-0.5 text-xs text-gray-700">{x}</span>
                        ))}
                      </div>
                    )}
                    <div className="mt-2 flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs text-gray-700">
                        {c.assignee ? (
                          <>
                            <span className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold" style={avatarColors(c.assignee)}>{initialOf(c.assignee)}</span>
                            {c.assignee}
                          </>
                        ) : (
                          <span className="rounded bg-orange-100 px-1.5 text-orange-800">{t("nobody")}</span>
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
