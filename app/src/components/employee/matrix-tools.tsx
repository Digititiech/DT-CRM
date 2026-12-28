"use client";
import { useRef, useState } from "react";
import type { Permissions } from "@/lib/permissions/features";

type Source = { id: string; name: string; perms: Permissions };

/**
 * Bulk tools for the permission matrix. They only change the choices on the
 * screen; nothing is saved until the admin presses Save.
 */
export function MatrixTools({ sources, text }: { sources: Source[]; text: Record<"all" | "readAll" | "none" | "copyFrom" | "choose" | "copy" | "applied", string> }) {
  const box = useRef<HTMLDivElement>(null);
  const [from, setFrom] = useState("");
  const [note, setNote] = useState("");
  const form = () => box.current?.closest("form") ?? null;
  const radios = () => Array.from(form()?.querySelectorAll<HTMLInputElement>('input[type=radio][name^="lvl_"]:not(:disabled)') ?? []);
  const extras = () => Array.from(form()?.querySelectorAll<HTMLInputElement>('input[type=checkbox][name^="ex_"]:not(:disabled)') ?? []);
  const clearPreset = () => {
    const p = form()?.querySelector<HTMLSelectElement>('select[name="preset"]');
    if (p) p.value = "";
  };
  const setAll = (level: "write" | "read" | "hidden", withExtras: boolean) => {
    for (const r of radios()) r.checked = r.value === level;
    for (const c of extras()) c.checked = withExtras;
    clearPreset();
    setNote(text.applied);
  };
  const copy = () => {
    const src = sources.find((x) => x.id === from);
    if (!src) return;
    for (const r of radios()) r.checked = r.value === (src.perms[r.name.slice(4)]?.level ?? "hidden");
    for (const c of extras()) c.checked = src.perms[c.dataset.feature ?? ""]?.extras?.[c.dataset.extra ?? ""] === true;
    clearPreset();
    setNote(text.applied);
  };
  const btn = "h-9 rounded-lg border border-line bg-surface px-3 text-sm font-semibold hover:bg-brand-soft";
  return (
    <div ref={box} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface p-3">
      <button type="button" className={btn} onClick={() => setAll("write", true)}>{text.all}</button>
      <button type="button" className={btn} onClick={() => setAll("read", false)}>{text.readAll}</button>
      <button type="button" className={btn} onClick={() => setAll("hidden", false)}>{text.none}</button>
      {sources.length > 0 && (
        <span className="flex flex-wrap items-center gap-2 border-s border-line ps-3">
          <label htmlFor="copy-from" className="text-sm">{text.copyFrom}</label>
          <select id="copy-from" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm">
            <option value="">{text.choose}</option>
            {sources.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <button type="button" disabled={!from} className={`${btn} disabled:opacity-50`} onClick={copy}>{text.copy}</button>
        </span>
      )}
      {note && <span role="status" className="text-sm text-muted">{note}</span>}
    </div>
  );
}
