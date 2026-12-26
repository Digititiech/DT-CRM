"use client";
import { useState } from "react";

/** Copy the code that puts this form on the company's own website; the code can be shown too. */
export function EmbedCode({ code, label, done, show, help }: { code: string; label: string; done: string; show: string; help: string }) {
  const [ok, setOk] = useState(false);
  const [open, setOpen] = useState(false);
  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => navigator.clipboard?.writeText(code).then(() => { setOk(true); setTimeout(() => setOk(false), 2000); })}
          className="h-9 rounded-[10px] border border-line px-3.5 text-sm font-semibold hover:bg-background"
          aria-live="polite"
        >
          {ok ? done : label}
        </button>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="text-xs text-muted underline">{show}</button>
      </div>
      {open && (
        <>
          <textarea readOnly dir="ltr" rows={5} value={code} onFocus={(e) => e.currentTarget.select()} className="w-full rounded-[10px] border border-line bg-line-soft p-2 font-mono text-[11px]" />
          <p className="text-xs text-subtle">{help}</p>
        </>
      )}
    </div>
  );
}
