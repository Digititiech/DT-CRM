import type { reportData } from "./service";

type Data = Awaited<ReturnType<typeof reportData>>;
export const REPORT_TABLES = ["summary", "byType", "byEmployee", "reasons", "complaints"] as const;
export type ReportTable = (typeof REPORT_TABLES)[number];

const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One report table as CSV that Excel opens in Arabic (UTF-8 with BOM). */
export function reportCsv(d: Data, table: ReportTable, h: (k: string) => string): string {
  let rows: unknown[][];
  switch (table) {
    case "summary":
      rows = [
        [h("metric"), h("value")],
        [h("newCustomers"), d.volume?.new_customers ?? 0],
        [h("inbound"), d.volume?.inbound ?? 0],
        [h("outboundCount"), d.volume?.outbound ?? 0],
        [h("won"), d.byType.reduce((a, x) => a + x.won, 0)],
        [h("lost"), d.byType.reduce((a, x) => a + x.lost, 0)],
        [h("abandoned"), d.byType.reduce((a, x) => a + x.abandoned, 0)],
        [h("ratingCountShort"), d.ratings?.n ?? 0],
        [h("rating"), d.ratings?.avg ?? ""],
      ];
      break;
    case "byType":
      rows = [[h("type"), h("created"), h("won"), h("lost"), h("abandoned"), h("openNow")], ...d.byType.map((x) => [x.type, x.created, x.won, x.lost, x.abandoned, x.open_now])];
      break;
    case "byEmployee":
      rows = [[h("employee"), h("openNow"), h("created"), h("won"), h("lost"), h("customers")], ...d.byEmployee.map((x) => [x.name, x.open_now, x.created, x.won, x.lost, x.customers])];
      break;
    case "reasons":
      rows = [[h("reason"), h("result"), h("count")], ...d.reasons.map((x) => [x.reason, h(x.status), x.n])];
      break;
    case "complaints":
      rows = [[h("kind"), h("count"), h("openNow")], ...d.complaints.map((x) => [x.kind, x.n, x.open_now])];
      break;
  }
  return "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
