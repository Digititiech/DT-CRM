"use client";
import { useEffect, useState, useTransition } from "react";
import { ConfirmDelete } from "@/components/confirm-delete";
import { bulkAction } from "./actions";
import { addToDraftAction } from "../campaigns/actions";
import { deleteContactsConfirmed } from "../delete-actions";
import type { BulkAction } from "@/lib/contacts/bulk";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";

const boxes = () => [...document.querySelectorAll<HTMLInputElement>("input[data-pick]")];

/** Header checkbox: picks or clears every customer on this page. */
export function PickAll({ label }: { label: string }) {
  return <input type="checkbox" aria-label={label} onChange={(e) => { for (const b of boxes()) b.checked = e.target.checked; document.dispatchEvent(new Event("pick-change")); }} />;
}

/** A row checkbox (rendered by the server table). */
export function PickRow({ id, label }: { id: string; label: string }) {
  return <input type="checkbox" data-pick value={id} aria-label={label} onChange={() => document.dispatchEvent(new Event("pick-change"))} />;
}

/**
 * The bar above the customers table. With customers picked: start a campaign
 * for them, set their owner, add or remove a tag, archive, stop messages, or
 * delete them. With none picked: a campaign for everyone in these results.
 */
export function CampaignPick({
  total,
  filter,
  can,
  people = [],
  drafts = [],
}: {
  total: number;
  filter: string;
  can: { campaign: boolean; assign: boolean; edit: boolean; delete: boolean };
  people?: { id: string; name: string }[];
  /** Saved (draft) campaigns the picked customers can be added to. */
  drafts?: { id: string; name: string }[];
}) {
  const t = useTranslations("contacts.pick");
  const router = useRouter();
  const query = useSearchParams().toString();
  const [picked, setPicked] = useState<{ query: string; ids: string[] }>({ query, ids: [] });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [tag, setTag] = useState("");
  const [pending, start] = useTransition();
  // New results show other rows: what was picked before no longer counts.
  const ids = picked.query === query ? picked.ids : [];
  // "Pick all N": every customer matching the filter, not just this page.
  const [allOf, setAllOf] = useState<string | null>(null);
  const all = allOf === query;
  const pageAll = ids.length > 0 && ids.length === boxes().length;
  const target = all ? { query: filter } : ids;
  const count = all ? total : ids.length;
  const setIds = (next: string[]) => setPicked({ query, ids: next });
  useEffect(() => {
    for (const b of boxes()) b.checked = false;
  }, [query]);
  useEffect(() => {
    const read = () => {
      setPicked({ query: new URLSearchParams(location.search).toString(), ids: boxes().filter((b) => b.checked).map((b) => b.value) });
      setAllOf(null);
    };
    document.addEventListener("pick-change", read);
    return () => document.removeEventListener("pick-change", read);
  }, []);
  const clear = () => {
    for (const b of boxes()) b.checked = false;
    setIds([]);
    setAllOf(null);
  };
  const run = (action: BulkAction) =>
    start(async () => {
      const r = await bulkAction(target, action);
      setMsg(r.ok ? { ok: true, text: r.failed ? t("doneSome", { n: r.done, f: r.failed }) : t("done", { n: r.done }) } : { ok: false, text: r.error });
      if (r.ok) {
        clear();
        router.refresh();
      }
    });
  const sel = "h-9 rounded-[10px] border border-line bg-surface px-2 text-[13px]";
  if (!ids.length)
    return (
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        {msg && <span role="status" className={msg.ok ? "text-emerald-700" : "text-danger"}>{msg.text}</span>}
        {can.campaign && drafts.length > 0 && <span className="text-muted">{t("draftsHint", { n: drafts.length })}</span>}
        {can.campaign && total > 0 && (
          <button type="button" onClick={() => router.push(`/campaigns/new?filter=${encodeURIComponent(filter)}`)} className="flex h-9 items-center gap-1.5 rounded-[10px] border border-line bg-surface px-3 text-gray-700 hover:border-brand hover:text-brand">
            <Icon name="campaigns" size={15} />
            {t("campaignAll", { n: total })}
          </button>
        )}
      </div>
    );
  return (
    <div role="toolbar" aria-label={t("bar")} aria-busy={pending} className="flex flex-wrap items-center gap-2 rounded-[12px] border border-brand/40 bg-brand-soft px-3 py-2 text-[13px]">
      <span className="font-semibold">{t("picked", { n: count })}</span>
      {pageAll && !all && total > ids.length && (
        <button type="button" onClick={() => setAllOf(query)} className="rounded-lg bg-surface px-2.5 py-1 font-semibold text-brand underline">
          {t("pickAllN", { n: total })}
        </button>
      )}
      {all && <button type="button" onClick={() => setAllOf(null)} className="text-xs text-muted underline">{t("pickPageOnly", { n: ids.length })}</button>}
      {can.campaign && (
        <button type="button" onClick={() => router.push(all ? `/campaigns/new?filter=${encodeURIComponent(filter)}` : `/campaigns/new?ids=${ids.join(",")}`)} className="flex h-9 items-center gap-1.5 rounded-[10px] bg-brand px-3 font-semibold text-brand-ink">
          <Icon name="campaigns" size={15} />
          {t("campaignPicked")}
        </button>
      )}
      {can.campaign && drafts.length > 0 && (
        <select
          aria-label={t("addToDraft")}
          value=""
          disabled={pending}
          onChange={(e) => {
            const id = e.target.value;
            if (!id) return;
            start(async () => {
              const r = await addToDraftAction(id, target);
              setMsg(r.ok ? { ok: true, text: t("addedToDraft", { n: r.added, total: r.total }) } : { ok: false, text: r.error });
              if (r.ok) clear();
            });
          }}
          className={sel}
        >
          <option value="">{t("addToDraft")}…</option>
          {drafts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      )}
      {can.assign && (
        <select aria-label={t("owner")} value="" disabled={pending} onChange={(e) => e.target.value && run({ kind: "owner", userId: e.target.value === "none" ? null : e.target.value })} className={sel}>
          <option value="">{t("owner")}…</option>
          <option value="none">{t("noOwner")}</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
      {can.edit && (
        <span className="flex items-center gap-1">
          <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder={t("tag")} aria-label={t("tag")} className="h-9 w-28 rounded-[10px] border border-line bg-surface px-2 text-[13px]" />
          <button type="button" disabled={!tag.trim() || pending} onClick={() => run({ kind: "tag_add", tag })} className="h-9 rounded-[10px] border border-line bg-surface px-2.5 disabled:opacity-50">{t("tagAdd")}</button>
          <button type="button" disabled={!tag.trim() || pending} onClick={() => run({ kind: "tag_remove", tag })} className="h-9 rounded-[10px] border border-line bg-surface px-2.5 disabled:opacity-50">{t("tagRemove")}</button>
        </span>
      )}
      {can.edit && (
        <select aria-label={t("more")} value="" disabled={pending} onChange={(e) => e.target.value && run({ kind: e.target.value } as BulkAction)} className={sel}>
          <option value="">{t("more")}…</option>
          <option value="archive">{t("archive")}</option>
          <option value="unarchive">{t("unarchive")}</option>
          <option value="dnd_on">{t("dndOn")}</option>
          <option value="dnd_off">{t("dndOff")}</option>
        </select>
      )}
      {can.delete && (
        <ConfirmDelete
          action={async (word) => {
            const r = await deleteContactsConfirmed(target, word);
            if (r.ok) {
              clear();
              setMsg({ ok: true, text: r.failed ? t("doneSome", { n: r.done, f: r.failed }) : t("deleted", { n: r.done }) });
              return { ok: true as const };
            }
            return r;
          }}
          title={t("deleteTitle", { n: count })}
          body={t("deleteBody")}
        />
      )}
      <button type="button" onClick={clear} className="text-muted underline">{t("clear")}</button>
      {msg && <span role="status" className={msg.ok ? "text-emerald-700" : "text-danger"}>{msg.text}</span>}
    </div>
  );
}
