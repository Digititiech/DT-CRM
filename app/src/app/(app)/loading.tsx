/** Shown at once while a page's data loads, so a click never looks frozen. */
export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="animate-pulse px-4 py-6 md:px-8">
      <span className="sr-only">جارٍ التحميل…</span>
      <div className="mb-6 h-7 w-48 rounded-lg bg-line" />
      <div className="mb-4 flex gap-2">
        <div className="h-9 w-28 rounded-lg bg-line-soft" />
        <div className="h-9 w-28 rounded-lg bg-line-soft" />
        <div className="h-9 w-28 rounded-lg bg-line-soft" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4">
            <div className="h-10 w-10 shrink-0 rounded-full bg-line-soft" />
            <div className="flex-1 space-y-2">
              <div className="h-3.5 w-1/3 rounded bg-line" />
              <div className="h-3 w-2/3 rounded bg-line-soft" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
