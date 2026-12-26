"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDelete } from "@/components/confirm-delete";
import { duplicateListAction, reorderListsAction, updateListAction } from "../actions";
import { deleteListConfirmed } from "../../delete-actions";

type L = { id: string; name: string; query: string; shared: boolean; pinned: boolean; canEdit: boolean; count: number };

/** Rename, reorder, show or hide as a tab, share with the team, copy or delete each smart list. */
export function ListsManager({ lists: initial, admin }: { lists: L[]; admin: boolean }) {
  const t = useTranslations("contacts.manage");
  const router = useRouter();
  const [lists, setLists] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (id: string, v: { name?: string; shared?: boolean; pinned?: boolean }) =>
    start(async () => {
      const r = await updateListAction(id, v);
      setErr(r.ok ? null : r.error);
      if (r.ok) setLists((ls) => ls.map((l) => (l.id === id ? { ...l, ...v } : l)));
    });
  const move = (i: number, d: -1 | 1) => {
    const next = [...lists];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    setLists(next);
    start(async () => void (await reorderListsAction(next.map((l) => l.id))));
  };
  if (!lists.length) return <p className="rounded-[14px] border border-dashed border-line p-8 text-center text-sm text-muted">{t("none")}</p>;
  return (
    <div className="overflow-hidden rounded-[14px] border border-line bg-surface">
      {err && <p role="alert" className="border-b border-line bg-red-50 px-4 py-2 text-sm text-red-800">{err}</p>}
      <ol aria-busy={pending}>
        {lists.map((l, i) => (
          <li key={l.id} className="flex flex-wrap items-center gap-3 border-t border-line-soft px-4 py-3 first:border-t-0">
            <span className="flex flex-col">
              <button type="button" disabled={!l.canEdit || i === 0} onClick={() => move(i, -1)} aria-label={t("up", { name: l.name })} className="text-subtle hover:text-brand disabled:opacity-30">▲</button>
              <button type="button" disabled={!l.canEdit || i === lists.length - 1} onClick={() => move(i, 1)} aria-label={t("down", { name: l.name })} className="text-subtle hover:text-brand disabled:opacity-30">▼</button>
            </span>
            <span className="min-w-0 flex-1">
              {l.canEdit ? (
                <input
                  defaultValue={l.name}
                  aria-label={t("name")}
                  onBlur={(e) => e.target.value.trim() && e.target.value !== l.name && save(l.id, { name: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  className="w-full rounded-lg border border-transparent bg-transparent px-2 py-1 font-semibold hover:border-line focus:border-brand focus:outline-none"
                />
              ) : (
                <span className="px-2 font-semibold">{l.name}</span>
              )}
              <span className="block px-2 text-xs text-gray-500">
                {t("count", { n: l.count })} · {l.shared ? t("sharedNote") : t("mineNote")}
              </span>
            </span>
            <label className="flex items-center gap-1.5 text-[13px]">
              <input type="checkbox" checked={l.pinned} disabled={!l.canEdit} onChange={(e) => save(l.id, { pinned: e.target.checked })} />
              {t("pinned")}
            </label>
            {admin && (
              <label className="flex items-center gap-1.5 text-[13px]">
                <input type="checkbox" checked={l.shared} disabled={!l.canEdit} onChange={(e) => save(l.id, { shared: e.target.checked })} />
                {t("shared")}
              </label>
            )}
            <Link href={`/contacts?${l.query}`} className="flex h-8 items-center rounded-lg border border-line px-3 text-[13px] hover:bg-background">{t("open")}</Link>
            <button type="button" onClick={() => start(async () => { await duplicateListAction(l.id, t("copy")); router.refresh(); })} className="flex h-8 items-center rounded-lg border border-line px-3 text-[13px] hover:bg-background">{t("duplicate")}</button>
            {l.canEdit && (
              <ConfirmDelete
                variant="icon"
                action={async (w) => {
                  const r = await deleteListConfirmed(l.id, w);
                  if ((r as { ok?: boolean })?.ok !== false) setLists((ls) => ls.filter((x) => x.id !== l.id));
                  return r;
                }}
                title={t("delete", { name: l.name })}
                body={t("deleteBody")}
              />
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
