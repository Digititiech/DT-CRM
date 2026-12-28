"use client";
import { useState } from "react";
import { btnGhost } from "./ui";
import { inputCls } from "@/components/ui-classes";

export type Choice = { id: string; name: string };
type L = { company: string; choose: string; role: string; agent: string; admin: string; preset: string; more: string; remove: string };

/** One or more companies, each with its own role and starting permissions. */
export function AssignFields({ companies, presets, labels: t, many = false }: { companies: Choice[]; presets: Choice[]; labels: L; many?: boolean }) {
  const [rows, setRows] = useState([{ key: 0, company: "", role: "agent" }]);
  const set = (key: number, v: Partial<(typeof rows)[number]>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...v } : x)));
  const taken = new Set(rows.map((r) => r.company).filter(Boolean));
  return (
    <div className="grid gap-3">
      {rows.map((r) => (
        <div key={r.key} className="grid gap-2 sm:grid-cols-[1.5fr_1fr_1fr_auto] sm:items-end">
          <label className="grid gap-1 text-sm">
            {t.company}
            <select name={`company_${r.key}`} value={r.company} onChange={(e) => set(r.key, { company: e.target.value })} className={inputCls}>
              <option value="">{t.choose}</option>
              {companies.filter((c) => c.id === r.company || !taken.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            {t.role}
            <select name={`role_${r.key}`} value={r.role} onChange={(e) => set(r.key, { role: e.target.value })} className={inputCls}>
              <option value="agent">{t.agent}</option>
              <option value="admin">{t.admin}</option>
            </select>
          </label>
          {r.role === "agent" ? (
            <label className="grid gap-1 text-sm">
              {t.preset}
              <select name={`preset_${r.key}`} className={inputCls} defaultValue="sales">
                {presets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          ) : <span className="hidden sm:block" />}
          {many && rows.length > 1 ? (
            <button type="button" onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))} className={btnGhost}>{t.remove}</button>
          ) : <span className="hidden sm:block" />}
        </div>
      ))}
      {many && rows.length < companies.length && (
        <button type="button" onClick={() => setRows((r) => [...r, { key: Math.max(...r.map((x) => x.key)) + 1, company: "", role: "agent" }])} className={`${btnGhost} justify-self-start`}>+ {t.more}</button>
      )}
    </div>
  );
}
