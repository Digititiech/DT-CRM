"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";

export type ListItem = {
  id: string;
  lastMessageAt: Date | null;
  unread: number;
  contactName: string | null;
  contactPhone: string;
  ownerUserId: string | null;
  numberLabel: string;
  lastBody: string | null;
  lastKind: string | null;
};

const filters = ["all", "mine", "unassigned"] as const;

export function ConversationList({ items, userId }: { items: ListItem[]; userId: string }) {
  const t = useTranslations("inbox");
  const fmt = useFormatter();
  const params = useParams<{ id?: string }>();
  const [f, setF] = useState<(typeof filters)[number]>("all");
  const shown = items.filter((c) => f === "all" || (f === "mine" ? c.ownerUserId === userId : !c.ownerUserId));
  return (
    <>
      <div className="mt-2 flex gap-1 px-4 pb-3 text-sm">
        {filters.map((k) => (
          <button key={k} onClick={() => setF(k)} className={`rounded-md px-2 py-1 ${f === k ? "bg-brand text-brand-ink" : "hover:bg-background"}`}>
            {t(`filters.${k}`)}
          </button>
        ))}
      </div>
      <ul className="flex-1 overflow-y-auto border-t border-line">
        {shown.length === 0 && <li className="p-4 text-sm text-muted">{t("empty")}</li>}
        {shown.map((c) => (
          <li key={c.id}>
            <Link
              href={`/inbox/${c.id}`}
              className={`block border-b border-line px-4 py-3 hover:bg-background ${params.id === c.id ? "bg-background" : ""}`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate font-medium">{c.contactName ?? <bdi dir="ltr">+{c.contactPhone}</bdi>}</span>
                {c.lastMessageAt && <span className="shrink-0 text-xs text-muted">{fmt.relativeTime(new Date(c.lastMessageAt))}</span>}
              </div>
              <div className="flex items-center justify-between gap-2 text-sm text-muted">
                <span className="truncate">{c.lastBody ?? (c.lastKind && c.lastKind !== "text" ? t(`media.${c.lastKind}` as "media.image") : "")}</span>
                {c.unread > 0 && <span className="shrink-0 rounded-full bg-brand px-2 text-xs text-brand-ink">{c.unread}</span>}
              </div>
              <div className="text-xs text-muted">
                {t("on")} {c.numberLabel}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
