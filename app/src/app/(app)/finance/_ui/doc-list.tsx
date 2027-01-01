import { getDates } from "@/lib/dates-server";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { abilities, type CompanyUser } from "@/lib/guard";
import { listDocs, type DocKind } from "@/lib/finance/service";
import { toMinor } from "@/lib/finance/money";
import { Money, StatusBadge, shownStatus } from "./bits";

const STATUSES: Record<"quote" | "invoice" | "delivery", string[]> = {
  quote: ["all", "draft", "sent", "accepted", "rejected", "expired"],
  invoice: ["all", "open", "overdue", "paid", "draft", "void"],
  delivery: ["all", "issued", "accepted", "void"],
};
/** Delivery notes show their own words for the same stored statuses. */
const label = (kind: string, st: string) => (kind === "delivery" ? (st === "issued" ? "st_awaiting" : st === "accepted" ? "st_received" : `st_${st}`) : `st_${st}`);

/** Quotes or invoices: status chips, search, table. */
export async function DocList({ user, kind, sp }: { user: CompanyUser; kind: "quote" | "invoice" | "delivery"; sp: { status?: string; q?: string } }) {
  const t = await getTranslations("finance");
  const dt = await getDates();
  const locale = await getLocale();
  const status = sp.status && STATUSES[kind].includes(sp.status) ? sp.status : "all";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
  const rows = await listDocs(actorOf(user), { kind: kind as DocKind, status: status === "all" ? undefined : status, q: sp.q });
  // credit notes are listed with the invoices
  const credits = kind === "invoice" && (status === "all" || status === "void") && !sp.q ? await listDocs(actorOf(user), { kind: "credit_note" }) : [];
  const all = [...rows, ...credits].sort((a, b) => +b.createdAt - +a.createdAt);
  const canWrite = abilities(user).can("finance", "write");
  const date = (d: string | null) => (d ? dt.day(d) : "—");
  const qs = (st: string) => `?${new URLSearchParams({ ...(st !== "all" ? { status: st } : {}), ...(sp.q ? { q: sp.q } : {}) })}`;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5">
          {STATUSES[kind].map((st) => (
            <Link key={st} href={qs(st)} aria-current={status === st ? "true" : undefined} className={`rounded-full border px-3 py-1 text-sm ${status === st ? "border-brand bg-brand-soft font-semibold text-brand" : "border-line text-gray-700 hover:bg-background"}`}>
              {t(label(kind, st))}
            </Link>
          ))}
        </div>
        <span className="flex-1" />
        <form className="flex w-full gap-2 sm:w-auto">
          {status !== "all" && <input type="hidden" name="status" value={status} />}
          <label className="sr-only" htmlFor="fq">{t("search")}</label>
          <input id="fq" name="q" defaultValue={sp.q} placeholder={t("search")} className="h-9 w-full rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand sm:w-64" />
        </form>
        {canWrite && kind !== "delivery" && (
          <Link href={`/finance/new?kind=${kind}`} className="flex h-9 items-center rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink">
            + {t(kind === "quote" ? "newQuote" : "newInvoice")}
          </Link>
        )}
      </div>
      {all.length === 0 ? (
        <p className="rounded-[14px] border border-dashed border-line p-8 text-center text-sm text-muted">{sp.q || status !== "all" ? t("noneFilter") : kind === "delivery" ? t("noneDelivery") : t("none")}</p>
      ) : (
        <div className="overflow-x-auto rounded-[14px] border border-line bg-surface">
          <table className="stack w-full text-sm">
            <thead className="bg-background text-start text-xs text-muted">
              <tr>
                <th className="px-3 py-2.5 text-start font-medium">{t("col_number")}</th>
                <th className="px-3 py-2.5 text-start font-medium">{t("col_customer")}</th>
                <th className="px-3 py-2.5 text-start font-medium">{t("col_date")}</th>
                {kind !== "delivery" && <th className="px-3 py-2.5 text-start font-medium">{t(kind === "quote" ? "col_valid" : "col_due")}</th>}
                {kind !== "delivery" && <th className="px-3 py-2.5 text-end font-medium">{t("col_total")}</th>}
                {kind === "invoice" && <th className="px-3 py-2.5 text-end font-medium">{t("col_balance")}</th>}
                <th className="px-3 py-2.5 text-start font-medium">{t("col_status")}</th>
              </tr>
            </thead>
            <tbody>
              {all.map((d) => {
                const st = shownStatus(d, today);
                const href = `/finance/docs/${d.id}`;
                return (
                  <tr key={d.id} className="relative border-t border-line-soft hover:bg-background">
                    <td className="stack-main px-3 py-2.5">
                      <Link href={href} className="font-medium after:absolute after:inset-0" dir="ltr">{d.number ?? <span className="text-subtle">{t("draftNo")}</span>}</Link>
                      {d.kind === "credit_note" && <span className="ms-1.5 rounded bg-line-soft px-1.5 py-0.5 text-[11px] text-muted">{t("kind_credit_note")}</span>}
                    </td>
                    <td data-label={t("col_customer")} className="px-3 py-2.5">{d.buyer.name || d.buyer.phone || "—"}</td>
                    <td data-label={t("col_date")} className="px-3 py-2.5 text-gray-600">{date(d.issueDate)}</td>
                    {kind !== "delivery" && <td data-label={t(kind === "quote" ? "col_valid" : "col_due")} className={`px-3 py-2.5 ${st === "overdue" ? "font-medium text-red-700" : "text-gray-600"}`}>{date(kind === "quote" ? d.validUntil : d.dueDate)}</td>}
                    {kind !== "delivery" && <td data-label={t("col_total")} className="px-3 py-2.5 text-end"><Money v={d.kind === "credit_note" ? `-${d.total}` : d.total} cur={d.currency} locale={locale} /></td>}
                    {kind === "invoice" && <td data-label={t("col_balance")} className="px-3 py-2.5 text-end">{d.kind === "invoice" && d.status !== "void" && d.status !== "draft" ? <Money v={toMinor(d.total, d.currency) - toMinor(d.paidTotal, d.currency)} cur={d.currency} locale={locale} /> : "—"}</td>}
                    <td data-label={t("col_status")} className="px-3 py-2.5"><StatusBadge status={st} label={t(`st_${st}`)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
