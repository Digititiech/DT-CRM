import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { dates, readDay, writeDay } from "../src/lib/dates";
import { render } from "../src/lib/templates/render";

describe("dates, day first", () => {
  it("writes them the company's way", () => {
    expect(writeDay("2026-12-05")).toBe("05-12-2026");
    expect(writeDay("2026-12-05", "dd/mm/yyyy")).toBe("05/12/2026");
    expect(writeDay("nonsense")).toBe("");
    const d = dates({ format: "dd-mm-yyyy", locale: "ar", timeZone: "Asia/Dubai" });
    // 22:00 UTC is already the next day in Dubai.
    expect(d.day(new Date("2026-12-05T22:00:00Z")).replace("\u200e", "")).toBe("06-12-2026");
  });
  it("reads what people type and refuses days that do not exist", () => {
    for (const x of ["05/12/2026", "5/12/2026", "05-12-2026", "05122026", "٠٥/١٢/٢٠٢٦", "2026-12-05"]) expect(readDay(x), x).toBe("2026-12-05");
    for (const x of ["31/02/2026", "12/2026", "2026", "13/13/2026", ""]) expect(readDay(x), x).toBeNull();
  });
  it("writes them so in messages, and leaves them plain for the program's own use", () => {
    const ctx = { contact: { custom: { expiry: "2027-01-31", note: "2027" } } };
    expect(render("{{field.expiry}} {{field.note}}", { ...ctx, dateFormat: "dd-mm-yyyy" })).toBe("31-01-2027 2027");
    expect(render("{{field.expiry}}", ctx)).toBe("2027-01-31");
  });
  it("no page uses the browser's own date box or format", () => {
    const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : e.name.endsWith(".tsx") ? [path.join(d, e.name)] : []));
    for (const f of files(path.join(__dirname, "../src"))) {
      const text = readFileSync(f, "utf8");
      if (!f.endsWith("date-input.tsx")) expect(text, f).not.toMatch(/type="(date|datetime-local)"/);
      expect(text, f).not.toMatch(/toLocaleDateString|dateStyle|month: "2-digit"/);
    }
  });
});
