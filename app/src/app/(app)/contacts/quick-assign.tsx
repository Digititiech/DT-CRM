"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { assignOwnerAction } from "./actions";

/** "No owner" tab: pick the employee right in the row (replaces the old assignment page). */
export function QuickAssign({ id, people, label }: { id: string; people: { id: string; name: string }[]; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState(false);
  return (
    <select
      aria-label={label}
      value=""
      disabled={pending}
      onChange={(e) => {
        const f = new FormData();
        f.set("owner", e.target.value);
        start(async () => {
          const r = await assignOwnerAction(id, f);
          setErr(!r.ok);
          if (r.ok) router.refresh();
        });
      }}
      className={`h-8 rounded-lg border bg-surface px-2 text-xs ${err ? "border-red-400" : "border-orange-300 text-orange-900"}`}
    >
      <option value="" disabled>{label}…</option>
      {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  );
}
