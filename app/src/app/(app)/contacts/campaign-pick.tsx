"use client";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { onTarget, readTarget, startPicking, type CampaignTarget } from "@/lib/client/campaign-target";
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
  const [msg, setMsg] = useState<{ ok: boolean; text: string; href?: string } | null>(null);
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
  // Came here from a campaign's "choose customers" button: what is picked goes into that campaign.
  const saved = useSyncExternalStore(onTarget, readTarget, () => "");
  const wanted = saved ? (JSON.parse(saved) as CampaignTarget) : null;
  const aim = wanted && can.campaign && drafts.some((d) => d.id === wanted.id) ? wanted : null;
  const addToAim = () =>
    start(async () => {
      if (!aim) return;
      const r = await addToDraftAction(aim.id, target);
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      startPicking(null);
      router.push(`/campaigns/${aim.id}/edit`);
    });
  const sel = "h-9 rounded-[10px] border border-line bg-surface px-2 text-[13px]";
  if (!ids.length)
    return (
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        {aim && (
          <div role="status" className="flex flex-wrap items-center gap-3 rounded-[12px] border border-brand/40 bg-brand-soft px-3 py-2">
            <Icon name="campaigns" size={16} />
            <span>{t("aimHelp", { name: aim.name })}</span>
            <button type="button" onClick={() => { startPicking(null); router.push(`/campaigns/${aim.id}/edit`); }} className="text-muted underline">{t("aimBack")}</button>
          </div>
        )}
        {msg && (
          <div role="status" className={`flex flex-wrap items-center gap-3 rounded-[12px] border px-3 py-2 ${msg.ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-800"}`}>
            <Icon name={msg.ok ? "check" : "close"} size={16} />
            <span>{msg.text}</span>
            {msg.href && (
              <a href={msg.href} className="flex h-8 items-center gap-1.5 rounded-[10px] bg-brand px-3 text-[13px] font-semibold text-brand-ink">
                <Icon name="campaigns" size={14} />
                {t("openCampaign")}
              </a>
            )}
            <button type="button" onClick={() => setMsg(null)} aria-label={t("dismiss")} className="text-current opacity-60 hover:opacity-100">
              <Icon name="close" size={14} />
            </button>
          </div>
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
      {aim && (
        <button type="button" disabled={pending} onClick={addToAim} className="flex h-9 items-center gap-1.5 rounded-[10px] bg-brand px-3 font-semibold text-brand-ink disabled:opacity-60">
          <Icon name="campaigns" size={15} />
          {t("aimAdd", { n: count, name: aim.name })}
        </button>
      )}
      {can.campaign && !aim && (
        <CampaignMenu
          drafts={drafts}
          pending={pending}
          onNew={() => router.push(all ? `/campaigns/new?filter=${encodeURIComponent(filter)}` : `/campaigns/new?ids=${ids.join(",")}`)}
          onAdd={(id) =>
            start(async () => {
              const r = await addToDraftAction(id, target);
              setMsg(r.ok ? { ok: true, text: r.added ? t("addedToDraft", { n: r.added, total: r.total }) : t("alreadyInDraft", { total: r.total }), href: `/campaigns/${id}/edit` } : { ok: false, text: r.error });
              if (r.ok) clear();
            })
          }
        />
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

/**
 * One "Promotion campaign" button for the picked customers: start a new
 * campaign for them, or add them to a campaign saved earlier (then open it,
 * preview and launch).
 */
function CampaignMenu({ drafts, pending, onNew, onAdd }: { drafts: { id: string; name: string }[]; pending: boolean; onNew: () => void; onAdd: (id: string) => void }) {
  const t = useTranslations("contacts.pick");
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button type="button" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((o) => !o)} className="flex h-9 items-center gap-1.5 rounded-[10px] bg-brand px-3 font-semibold text-brand-ink">
        <Icon name="campaigns" size={15} />
        {t("campaign")}
        <Icon name="chevron" size={13} />
      </button>
      {open && (
        <div role="menu" className="absolute start-0 top-11 z-40 w-72 max-sm:fixed max-sm:inset-x-3 max-sm:bottom-20 max-sm:top-auto max-sm:max-h-[70vh] max-sm:w-auto max-sm:overflow-y-auto rounded-xl border border-line bg-surface p-1.5 text-sm shadow-xl">
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onNew(); }} className="flex w-full flex-col items-start rounded-lg px-3 py-2 text-start hover:bg-background">
            <span className="font-semibold">{t("campaignNew")}</span>
            <span className="text-xs text-muted">{t("campaignNewHelp")}</span>
          </button>
          <div className="my-1 border-t border-line-soft" />
          <div className="px-3 pb-1 pt-1.5 text-xs font-semibold text-gray-600">{t("campaignSaved")}</div>
          {drafts.length === 0 ? (
            <p className="px-3 pb-2 text-xs text-muted">{t("campaignNoSaved")}</p>
          ) : (
            <ul className="max-h-56 overflow-y-auto">
              {drafts.map((d) => (
                <li key={d.id}>
                  <button type="button" role="menuitem" disabled={pending} onClick={() => { setOpen(false); onAdd(d.id); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start hover:bg-background">
                    <Icon name="plus" size={13} />
                    <span className="flex-1 truncate">{d.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
