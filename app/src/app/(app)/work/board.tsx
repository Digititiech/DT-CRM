"use client";
import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { moveAction } from "./actions";

export type Card = { id: string; ref: number; stage: string; title: string; subtitle: string; assignee: string };

/** Kanban with native drag and drop; moves are optimistic and saved by a server action. */
export function Board({ stages, cards }: { stages: { key: string; name: string }[]; cards: Card[] }) {
  const [, start] = useTransition();
  const [view, move] = useOptimistic(cards, (state, m: { id: string; stage: string }) =>
    state.map((c) => (c.id === m.id ? { ...c, stage: m.stage } : c)),
  );
  return (
    <div className="flex flex-1 gap-4 overflow-x-auto p-6">
      {stages.map((st) => {
        const col = view.filter((c) => c.stage === st.key);
        return (
          <section
            key={st.key}
            className="flex w-72 shrink-0 flex-col rounded-lg bg-background"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              const id = e.dataTransfer.getData("text/plain");
              if (!id) return;
              start(async () => {
                move({ id, stage: st.key });
                await moveAction(id, st.key);
              });
            }}
          >
            <h2 className="flex items-center justify-between px-3 py-2 text-sm font-semibold">
              {st.name}
              <span className="rounded-full bg-surface px-2 text-xs text-muted">{col.length}</span>
            </h2>
            <ul className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
              {col.map((c) => (
                <li
                  key={c.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData("text/plain", c.id)}
                  className="cursor-grab rounded-md border border-line bg-surface p-3 shadow-sm active:cursor-grabbing"
                >
                  <Link href={`/work/item/${c.id}`} className="block">
                    <div className="text-xs text-muted">#{c.ref}</div>
                    <div className="font-medium">{c.title}</div>
                    {c.subtitle && <div className="text-sm text-muted">{c.subtitle}</div>}
                    {c.assignee && <div className="mt-1 text-xs text-muted">{c.assignee}</div>}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
