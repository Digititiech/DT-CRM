import { getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { actorOf } from "@/lib/session";
import { hasExtra } from "@/lib/permissions/features";
import { reportData, type Period } from "@/lib/reports/service";
import { REPORT_TABLES, reportCsv, type ReportTable } from "@/lib/reports/csv";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";

/** A report table as a CSV file (opens in Excel). Admins, or the reports "export" permission. Audited. */
export async function GET(req: Request) {
  const u = await getSessionUser();
  if (!u?.companyId) return new Response("unauthorized", { status: 401 });
  if (u.role !== "admin" && !hasExtra(u, u.companyFeatures, "reports", "export")) return new Response("forbidden", { status: 403 });
  const p = new URL(req.url).searchParams;
  const d = Number(p.get("days"));
  const days = ([7, 30, 90, 365].includes(d) ? d : 30) as Period;
  const table = (REPORT_TABLES as readonly string[]).includes(p.get("table") ?? "") ? (p.get("table") as ReportTable) : "summary";
  const actor = actorOf(u);
  const t = await getTranslations("reports");
  const data = await reportData(actor, days);
  const csv = reportCsv(data, table, (k) => (t.has(k) ? t(k as "type") : k));
  await withActor(actor, (tx) => tx.insert(s.auditLog).values({ actorUserId: u.id, entity: "report", entityId: table, action: "exported", data: { days } }));
  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="report-${table}-${days}d-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" },
  });
}
