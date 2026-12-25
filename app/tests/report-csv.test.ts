import { describe, it, expect } from "vitest";
import { reportCsv } from "../src/lib/reports/csv";

const d = {
  days: 30 as const,
  byType: [{ type: "شكوى, عامة", created: 3, won: 1, lost: 1, abandoned: 0, open_now: 2 }],
  byEmployee: [],
  reasons: [{ status: "lost", reason: "السعر", n: 1 }],
  complaints: [],
  ratings: { n: 2, avg: 4.5, good: 2 },
  volume: { inbound: 10, outbound: 8, new_customers: 4 },
};
const h = (k: string) => ({ type: "النوع", lost: "خاسرة" })[k] ?? k;

describe("report CSV", () => {
  it("starts with a BOM, quotes commas and labels statuses", () => {
    const csv = reportCsv(d as never, "byType", h);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"شكوى, عامة",3,1,1,0,2');
    expect(reportCsv(d as never, "reasons", h)).toContain("السعر,خاسرة,1");
    expect(reportCsv(d as never, "summary", h)).toContain("newCustomers,4");
  });
});
