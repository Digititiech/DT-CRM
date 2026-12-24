import { actorOf, getSessionUser } from "@/lib/auth";
import { importTemplateHeader } from "@/lib/contacts/import-csv";

/** The customer import template: a CSV with the company's columns (opens in Excel). */
export async function GET() {
  const user = await getSessionUser();
  if (!user?.companyId) return new Response("unauthorized", { status: 401 });
  const head = await importTemplateHeader(actorOf(user));
  const example = ["مريم الكعبي", "0501234567", "maryam@example.com", "vip|عرض العيد", ""];
  const q = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const body = "\uFEFF" + [head.map(q).join(","), [...example, ...head.slice(example.length).map(() => "")].map(q).join(",")].join("\r\n") + "\r\n";
  return new Response(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="customers-template.csv"` } });
}
