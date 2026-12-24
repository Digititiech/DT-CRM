"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";
import { mergeContactAction, archiveContactAction, deleteContactAction, dndAction } from "../actions";

export function DndSwitch({ id, on, canWrite }: { id: string; on: boolean; canWrite: boolean }) {
  const t = useTranslations("contacts.profile");
  const [value, setValue] = useState(on);
  const [pending, start] = useTransition();
  return (
    <label className="flex items-center gap-2.5 text-sm">
      <span className="flex-1">{t("dndLabel")}</span>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={t("dndLabel")}
        disabled={!canWrite || pending}
        onClick={() =>
          start(async () => {
            const next = !value;
            setValue(next);
            const r = await dndAction(id, next);
            if (!r.ok) setValue(!next);
          })
        }
        className={`relative h-[26px] w-11 shrink-0 rounded-full transition ${value ? "bg-brand" : "bg-gray-300"} disabled:opacity-60`}
      >
        <span className={`absolute top-[3px] h-5 w-5 rounded-full bg-white transition-all ${value ? "end-[3px]" : "start-[3px]"}`} />
      </button>
    </label>
  );
}

export function HeaderActions({ id, archived, canWrite, canDelete }: { id: string; archived: boolean; canWrite: boolean; canDelete: boolean }) {
  const t = useTranslations("contacts.profile");
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const btn = "flex h-10 items-center gap-1.5 rounded-[10px] border border-line bg-surface px-3 text-[13px] text-gray-700 hover:bg-background disabled:opacity-50";
  return (
    <>
      {err && <span role="alert" className="self-center text-xs text-danger">{err}</span>}
      {canWrite && (
        <button
          disabled={pending}
          onClick={() => start(async () => {
            const r = await archiveContactAction(id, !archived);
            setErr(r.ok ? null : r.error);
          })}
          className={btn}
        >
          <Icon name="archive" size={15} />
          {archived ? t("unarchive") : t("archive")}
        </button>
      )}
      {canDelete && (
        <button
          disabled={pending}
          onClick={() => {
            const phone = prompt(t("mergeAsk"));
            if (!phone) return;
            start(async () => {
              const r = await mergeContactAction(id, phone);
              setErr(r.ok ? null : r.error === "no customer with that phone" ? t("mergeNotFound") : r.error);
            });
          }}
          className={btn}
        >
          <Icon name="merge" size={15} />
          {t("merge")}
        </button>
      )}
      {canDelete && (
        <button
          disabled={pending}
          onClick={() => {
            const phone = prompt(t("deleteConfirm"));
            if (!phone) return;
            start(async () => {
              const r = await deleteContactAction(id, phone);
              if (r && !r.ok) setErr(r.error);
            });
          }}
          className={`${btn} border-red-200 text-red-700 hover:bg-red-50`}
        >
          <Icon name="trash" size={15} />
          {t("delete")}
        </button>
      )}
    </>
  );
}
