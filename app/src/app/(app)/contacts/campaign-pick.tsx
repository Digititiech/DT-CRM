"use client";
import { useEffect, useState } from "react";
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
 * The bar that appears when customers are picked: start a promotion campaign
 * for them. "Everyone in these results" sends the page's filter instead.
 */
export function CampaignPick({ total, filter }: { total: number; filter: string }) {
  const t = useTranslations("contacts.pick");
  const router = useRouter();
  const query = useSearchParams().toString();
  const [picked, setPicked] = useState<{ query: string; ids: string[] }>({ query, ids: [] });
  // New results show other rows: what was picked before no longer counts.
  const ids = picked.query === query ? picked.ids : [];
  const setIds = (next: string[]) => setPicked({ query, ids: next });
  useEffect(() => {
    for (const b of boxes()) b.checked = false;
  }, [query]);
  useEffect(() => {
    const read = () => setPicked({ query: new URLSearchParams(location.search).toString(), ids: boxes().filter((b) => b.checked).map((b) => b.value) });
    document.addEventListener("pick-change", read);
    return () => document.removeEventListener("pick-change", read);
  }, []);
  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px]">
      {ids.length > 0 ? (
        <>
          <span className="font-semibold">{t("picked", { n: ids.length })}</span>
          <button type="button" onClick={() => router.push(`/campaigns/new?ids=${ids.join(",")}`)} className="flex h-9 items-center gap-1.5 rounded-[10px] bg-brand px-3 font-semibold text-brand-ink">
            <Icon name="campaigns" size={15} />
            {t("campaignPicked")}
          </button>
          <button type="button" onClick={() => { for (const b of boxes()) b.checked = false; setIds([]); }} className="text-muted underline">{t("clear")}</button>
        </>
      ) : (
        total > 0 && (
          <button type="button" onClick={() => router.push(`/campaigns/new?filter=${encodeURIComponent(filter)}`)} className="flex h-9 items-center gap-1.5 rounded-[10px] border border-line bg-surface px-3 text-gray-700 hover:border-brand hover:text-brand">
            <Icon name="campaigns" size={15} />
            {t("campaignAll", { n: total })}
          </button>
        )
      )}
    </div>
  );
}
