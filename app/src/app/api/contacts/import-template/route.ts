import { actorOf, getSessionUser } from "@/lib/auth";
import { importTemplateHeader } from "@/lib/contacts/import-csv";
import { writeXlsx } from "@/lib/contacts/sheet";

/** The customer import template: an Excel file with the company's own columns, and no sample row that could be imported by mistake. */
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user?.companyId) return new Response("unauthorized", { status: 401 });
  const head = await importTemplateHeader(actorOf(user));
  if (new URL(req.url).searchParams.get("format") === "csv") {
    const q = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    return new Response(`\uFEFF${head.map(q).join(",")}\r\n`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="customers-template.csv"` } });
  }
  return new Response(Buffer.from(writeXlsx("العملاء", [head])), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="customers-template.xlsx"` } });
}
