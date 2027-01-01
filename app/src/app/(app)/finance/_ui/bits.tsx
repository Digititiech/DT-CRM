import { formatMoney, toMinor } from "@/lib/finance/money";

const TONE: Record<string, string> = {
  draft: "bg-line-soft text-gray-700",
  sent: "bg-sky-100 text-sky-800",
  accepted: "bg-emerald-100 text-emerald-800",
  rejected: "bg-red-50 text-red-800",
  expired: "bg-amber-100 text-amber-800",
  issued: "bg-amber-100 text-amber-900",
  partially_paid: "bg-sky-100 text-sky-800",
  paid: "bg-emerald-100 text-emerald-800",
  void: "bg-line-soft text-gray-500 line-through",
  overdue: "bg-red-100 text-red-800",
  awaiting: "bg-amber-100 text-amber-900",
  received: "bg-emerald-100 text-emerald-800",
};

export function StatusBadge({ status, label }: { status: string; label: string }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${TONE[status] ?? TONE.draft}`}>{label}</span>;
}

/** A stored decimal ("1050.000") shown in the currency, numbers kept left-to-right. */
export function Money({ v, cur, locale, className }: { v: string | number; cur: string; locale: string; className?: string }) {
  const minor = typeof v === "number" ? v : toMinor(v, cur);
  return (
    <span dir="ltr" className={`whitespace-nowrap tabular-nums ${className ?? ""}`}>
      {formatMoney(minor, cur, locale === "ar" ? "ar" : "en")}
    </span>
  );
}

/** "overdue" is shown instead of unpaid when the due date has passed. */
export function shownStatus(d: { kind: string; status: string; dueDate: string | null }, today: string) {
  if (d.kind === "delivery") return d.status === "issued" ? "awaiting" : d.status === "accepted" ? "received" : d.status;
  return d.kind === "invoice" && (d.status === "issued" || d.status === "partially_paid") && d.dueDate && d.dueDate < today ? "overdue" : d.status;
}
