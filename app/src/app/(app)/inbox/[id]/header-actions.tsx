"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";
import { claimAction, starAction, transferAction } from "../actions";
import { deleteConversationConfirmed } from "../../delete-actions";
import { ConfirmDelete } from "@/components/confirm-delete";

/** Star, take (team inbox) and transfer buttons in the conversation header. */
export function ThreadHeaderActions({
  conversationId,
  starred,
  unowned,
  canClaim,
  canTransfer,
  team,
  canDelete = false,
  contactLabel = "",
  afterDelete = "/inbox",
}: {
  afterDelete?: string;
  conversationId: string;
  starred: boolean;
  unowned: boolean;
  canClaim: boolean;
  canTransfer: boolean;
  team: { id: string; name: string }[];
  canDelete?: boolean;
  contactLabel?: string;
}) {
  const t = useTranslations("inbox");
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      setErr(r.ok ? null : (r.error ?? t("failed")));
    });
  const btn = "flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-[13px] hover:bg-background disabled:opacity-50";
  return (
    <div className="flex items-center gap-2">
      {err && <span role="alert" className="text-xs text-danger">{err}</span>}
      <button aria-pressed={starred} aria-label={starred ? t("unstar") : t("star")} disabled={pending} onClick={() => run(() => starAction(conversationId))} className={`${btn} ${starred ? "text-amber-500" : ""}`}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill={starred ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" aria-hidden="true">
          <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z" />
        </svg>
      </button>
      {unowned && canClaim && (
        <button disabled={pending} onClick={() => run(() => claimAction(conversationId))} className="h-9 rounded-xl bg-brand px-3 text-[13px] font-semibold text-brand-ink disabled:opacity-50">
          {t("claim")}
        </button>
      )}
      {canTransfer && !unowned && team.length > 0 && (
        <label className={`${btn} relative cursor-pointer`}>
          <Icon name="transfer" size={16} />
          <span className="sr-only">{t("transfer")}</span>
          <select
            aria-label={t("transfer")}
            defaultValue=""
            disabled={pending}
            onChange={(e) => {
              const to = e.target.value;
              if (to) run(() => transferAction(conversationId, to));
              e.target.value = "";
            }}
            className="cursor-pointer bg-transparent outline-none max-sm:absolute max-sm:inset-0 max-sm:w-full max-sm:opacity-0"
          >
            <option value="">{t("transfer")}</option>
            {team.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
      )}
      {canDelete && (
        <ConfirmDelete variant="icon" action={deleteConversationConfirmed.bind(null, conversationId)} title={t("deleteTitle", { name: contactLabel })} body={t("deleteBody")} redirectTo={afterDelete} />
      )}
    </div>
  );
}
