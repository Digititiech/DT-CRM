"use client";
import { useState } from "react";

export function CopyLink({ url, label, done }: { url: string; label: string; done: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard?.writeText(url).then(() => { setOk(true); setTimeout(() => setOk(false), 2000); })}
      className="h-9 rounded-[10px] border border-line px-3.5 text-sm font-semibold hover:bg-background"
      aria-live="polite"
    >
      {ok ? done : label}
    </button>
  );
}
