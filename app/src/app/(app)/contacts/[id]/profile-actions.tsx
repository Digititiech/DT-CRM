"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";
import { mergeContactAction, archiveContactAction, dndAction, setOwnerAction, setFollowerIdsAction, setTagsAction } from "../actions";
import { tagColors } from "@/lib/ui/tags";
import { deleteContactConfirmed } from "../../delete-actions";
import { ConfirmDelete } from "@/components/confirm-delete";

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

export function HeaderActions({ id, archived, canWrite, canDelete, label }: { id: string; archived: boolean; canWrite: boolean; canDelete: boolean; label: string }) {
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
        <ConfirmDelete
          action={deleteContactConfirmed.bind(null, id)}
          title={t("deleteTitle", { name: label })}
          body={t("deleteBody")}
          redirectTo="/contacts"
        />
      )}

    </>
  );
}

/** Owner shown and changed in place in the profile header. */
export function OwnerPicker({ id, owner, people, canChange }: { id: string; owner: string | null; people: { id: string; name: string }[]; canChange: boolean }) {
  const t = useTranslations("contacts");
  const [value, setValue] = useState(owner ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const name = people.find((p) => p.id === value)?.name;
  if (!canChange) return <span className="text-[13px]">{name ?? t("noOwner")}</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <select
        aria-label={t("owner")}
        value={value}
        disabled={pending}
        onChange={(e) => {
          const v = e.target.value;
          const prev = value;
          setValue(v);
          start(async () => {
            const r = await setOwnerAction(id, v || null);
            if (!r.ok) {
              setValue(prev);
              setErr(r.error);
            } else setErr(null);
          });
        }}
        className="h-8 rounded-lg border border-line bg-surface px-2 text-[13px] font-semibold outline-none focus:border-brand"
      >
        <option value="">{t("noOwner")}</option>
        {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      {err && <span role="alert" className="text-xs text-danger">{err}</span>}
    </span>
  );
}

/** A small popover of checkboxes that saves when closed: followers or tags. */
function ChipsPicker({
  label,
  chips,
  options,
  selected,
  onSave,
  allowNew,
  chipStyle,
}: {
  label: string;
  chips: { key: string; text: string }[];
  options: { value: string; text: string }[];
  selected: string[];
  onSave: (values: string[]) => Promise<{ ok: boolean; error?: string }>;
  allowNew?: boolean;
  chipStyle?: (text: string) => React.CSSProperties | undefined;
}) {
  const t = useTranslations("contacts.profile");
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<string[]>(selected);
  const [extra, setExtra] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const close = () => {
    const next = extra.trim() ? [...sel, extra.trim()] : sel;
    setOpen(false);
    setExtra("");
    if (next.slice().sort().join("|") === selected.slice().sort().join("|")) return;
    start(async () => {
      const r = await onSave(next);
      setErr(r.ok ? null : (r.error ?? "error"));
    });
  };
  return (
    <span className="relative inline-flex flex-wrap items-center gap-1.5">
      {chips.map((c) => (
        <span key={c.key} className="rounded-[10px] bg-line-soft px-2.5 py-0.5 text-xs" style={chipStyle?.(c.text)}>{c.text}</span>
      ))}
      <button type="button" aria-expanded={open} aria-label={label} disabled={pending} onClick={() => (open ? close() : setOpen(true))} className="flex h-6 items-center rounded-[10px] border border-dashed border-line px-2 text-xs text-muted hover:border-brand hover:text-brand">
        {chips.length ? t("change") : `+ ${label}`}
      </button>
      {open && (
        <span className="absolute start-0 top-8 z-30 flex w-64 flex-col gap-1 rounded-xl border border-line bg-surface p-3 shadow-lg">
          <span className="max-h-56 overflow-y-auto">
            {options.map((o) => (
              <label key={o.value} className="flex items-center gap-2 py-0.5 text-sm">
                <input type="checkbox" checked={sel.includes(o.value)} onChange={(e) => setSel(e.target.checked ? [...sel, o.value] : sel.filter((x) => x !== o.value))} />
                {o.text}
              </label>
            ))}
          </span>
          {allowNew && <input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder={t("newTag")} className="mt-1 h-8 rounded-lg border border-line px-2 text-sm outline-none focus:border-brand" />}
          <button type="button" onClick={close} className="mt-1 h-8 rounded-lg bg-brand text-sm font-semibold text-brand-ink">{t("done")}</button>
        </span>
      )}
      {err && <span role="alert" className="text-xs text-danger">{err}</span>}
    </span>
  );
}

export function FollowersPicker({ id, followers, people }: { id: string; followers: string[]; people: { id: string; name: string }[] }) {
  const t = useTranslations("contacts");
  const name = new Map(people.map((p) => [p.id, p.name]));
  return (
    <ChipsPicker
      label={t("followers")}
      chips={followers.map((f) => ({ key: f, text: name.get(f) ?? "—" }))}
      options={people.map((p) => ({ value: p.id, text: p.name }))}
      selected={followers}
      onSave={(v) => setFollowerIdsAction(id, v)}
    />
  );
}

export function TagsPicker({ id, tags, all, canWrite }: { id: string; tags: string[]; all: string[]; canWrite: boolean }) {
  const t = useTranslations("contacts.profile");
  if (!canWrite) return <>{tags.map((n) => <span key={n} className="rounded-[10px] px-2.5 py-0.5 text-xs" style={tagColors(n)}>{n}</span>)}</>;
  return (
    <ChipsPicker
      label={t("tags")}
      chips={tags.map((n) => ({ key: n, text: n }))}
      options={[...new Set([...all, ...tags])].sort().map((n) => ({ value: n, text: n }))}
      selected={tags}
      onSave={(v) => setTagsAction(id, v)}
      allowNew
      chipStyle={tagColors}
    />
  );
}
