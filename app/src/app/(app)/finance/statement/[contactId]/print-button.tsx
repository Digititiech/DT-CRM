"use client";
export function PrintButton({ label }: { label: string }) {
  return <button type="button" onClick={() => window.print()} className="h-9 rounded-[10px] border border-line bg-surface px-3 text-sm hover:bg-background">{label}</button>;
}
