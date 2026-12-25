import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations, getFormatter } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { abilities, requireFeature } from "@/lib/guard";
import { reportData, type Period } from "@/lib/reports/service";

const PERIODS: Period[] = [7, 30, 90, 365];

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-[14px] border border-line bg-white p-4">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1 text-[26px] font-bold tabular-nums">{value}</div>
      {sub && <div className="text-xs text-muted">{sub}</div>}
    </div>
  );
}

function Table({ title, head, rows, empty, exportHref, exportLabel }: { title: string; head: string[]; rows: (string | number)[][]; empty: string; exportHref?: string; exportLabel?: string }) {
  return (
    <section className="overflow-hidden rounded-[14px] border border-line bg-white">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <h2 className="flex-1 font-bold">{title}</h2>
        {exportHref && <a href={exportHref} className="text-[13px] font-semibold text-brand">{exportLabel}</a>}
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-line-soft text-muted">
              <tr>{head.map((h, i) => <th key={h} className={`px-4 py-2 font-semibold ${i ? "text-center" : "text-start"}`}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-line-soft">
                  {r.map((c, j) => <td key={j} className={`px-4 py-2 ${j ? "text-center tabular-nums" : ""}`}>{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Manager reports: requests by type and employee, close reasons, complaints, ratings, messages. */
export default async function Reports({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const user = await requireFeature("reports");
  if (user.role === "agent") redirect("/");
  const t = await getTranslations("reports");
  const fmt = await getFormatter();
  const d = Number((await searchParams).days);
  const days: Period = (PERIODS as number[]).includes(d) ? (d as Period) : 30;
  const r = await reportData(actorOf(user), days);
  const n = (x: number | null | undefined) => fmt.number(x ?? 0);
  const won = r.byType.reduce((a, x) => a + x.won, 0), lost = r.byType.reduce((a, x) => a + x.lost + x.abandoned, 0);
  const canExport = user.role === "admin" || abilities(user).extra("reports", "export");
  const ex = (table: string) => (canExport ? { exportHref: `/api/reports/export?days=${days}&table=${table}`, exportLabel: t("export") } : {});
  const statusLabel = (s: string) => (s === "lost" ? t("lost") : t("abandoned"));
  return (
    <div className="flex max-w-6xl flex-col gap-5 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <h1 className="text-[22px] font-bold">{t("title")}</h1>
          <p className="text-sm text-muted">{t("help")}</p>
        </div>
        <nav aria-label={t("period")} className="flex gap-1 rounded-[10px] bg-line-soft p-1 text-sm">
          {PERIODS.map((p) => (
            <Link key={p} href={`/reports?days=${p}`} aria-current={p === days ? "page" : undefined} className={`rounded-lg px-3 py-1.5 ${p === days ? "bg-white font-semibold shadow-sm" : "text-muted"}`}>
              {t("days", { n: p })}
            </Link>
          ))}
        </nav>
        {canExport && <a href={`/api/reports/export?days=${days}&table=summary`} className="flex h-9 items-center rounded-[10px] border border-line px-3 text-sm font-semibold">{t("exportSummary")}</a>}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label={t("newCustomers")} value={n(r.volume?.new_customers)} />
        <Tile label={t("inbound")} value={n(r.volume?.inbound)} sub={t("outbound", { n: n(r.volume?.outbound) })} />
        <Tile label={t("closed")} value={n(won + lost)} sub={t("wonOf", { won: n(won), pct: won + lost ? Math.round((won * 100) / (won + lost)) : 0 })} />
        <Tile label={t("rating")} value={r.ratings?.avg != null ? fmt.number(r.ratings.avg, { maximumFractionDigits: 2 }) + " / 5" : "—"} sub={t("ratingCount", { n: n(r.ratings?.n), good: n(r.ratings?.good) })} />
      </div>
      <Table {...ex("byType")} title={t("byType")} empty={t("empty")} head={[t("type"), t("created"), t("won"), t("lost"), t("abandoned"), t("openNow")]} rows={r.byType.map((x) => [x.type, n(x.created), n(x.won), n(x.lost), n(x.abandoned), n(x.open_now)])} />
      <Table {...ex("byEmployee")} title={t("byEmployee")} empty={t("empty")} head={[t("employee"), t("openNow"), t("created"), t("won"), t("lost"), t("customers")]} rows={r.byEmployee.map((x) => [x.name, n(x.open_now), n(x.created), n(x.won), n(x.lost), n(x.customers)])} />
      <div className="grid gap-5 md:grid-cols-2">
        <Table {...ex("reasons")} title={t("reasons")} empty={t("empty")} head={[t("reason"), t("result"), t("count")]} rows={r.reasons.map((x) => [x.reason, statusLabel(x.status), n(x.n)])} />
        <Table {...ex("complaints")} title={t("complaints")} empty={t("empty")} head={[t("kind"), t("count"), t("openNow")]} rows={r.complaints.map((x) => [x.kind, n(x.n), n(x.open_now)])} />
      </div>
    </div>
  );
}
