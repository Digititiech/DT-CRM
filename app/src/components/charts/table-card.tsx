"use client";

/** A report table with its own CSV download (Excel, Arabic), built from the rows shown. */
export function TableCard({ title, help, head, rows, empty, csvName, csvLabel, numeric = [] }: { title: string; help?: string; head: string[]; rows: (string | number | null)[][]; empty: string; csvName: string; csvLabel: string; numeric?: number[] }) {
  const download = () => {
    const cell = (v: unknown) => {
      const s = v == null ? "" : String(v);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = "\uFEFF" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `${csvName}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <section className="overflow-hidden rounded-[14px] border border-line bg-surface">
      <header className="flex items-start gap-2 border-b border-line-soft px-4 py-3">
        <div className="flex-1">
          <h2 className="font-bold">{title}</h2>
          {help && <p className="text-xs text-muted">{help}</p>}
        </div>
        {rows.length > 0 && <button type="button" onClick={download} className="text-[13px] font-semibold text-brand hover:underline">{csvLabel}</button>}
      </header>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">{empty}</p>
      ) : (
        <div className="max-h-[480px] overflow-y-auto">
          <table className="stack w-full text-sm">
            <thead className="sticky top-0 bg-[#F9FAFB] text-xs text-gray-600">
              <tr>{head.map((h, i) => <th key={h} scope="col" className={`px-4 py-2 font-semibold ${numeric.includes(i) ? "text-end" : "text-start"}`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-line-soft hover:bg-background">
                  {r.map((c, j) => <td key={j} data-label={j ? head[j] : undefined} className={`px-4 py-2 ${numeric.includes(j) ? "text-end tabular-nums" : ""}`}>{c ?? "—"}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
