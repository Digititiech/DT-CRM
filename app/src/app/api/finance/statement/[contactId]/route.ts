import { actorOf, getSessionUser } from "@/lib/auth";
import { can } from "@/lib/permissions/features";
import { customerStatement } from "@/lib/finance/sending";

const ok = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const cell = (v: string) => (/^[=+\-@]/.test(v) && !/^-?\d/.test(v) ? `'${v}` : /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const KIND = { invoice: "فاتورة", credit_note: "إشعار دائن", payment: "إيصال قبض" };

/** A customer's statement as CSV (UTF-8 with BOM so Excel shows Arabic). The database decides which documents the person sees. */
export async function GET(req: Request, { params }: { params: Promise<{ contactId: string }> }) {
  const u = await getSessionUser();
  if (!u?.companyId) return new Response("unauthorized", { status: 401 });
  if (!can(u, u.companyFeatures, "finance", "read")) return new Response("forbidden", { status: 403 });
  const { contactId } = await params;
  const sp = new URL(req.url).searchParams;
  const [from, to] = [ok(sp.get("from")), ok(sp.get("to"))];
  if (!from || !to || !/^[0-9a-f-]{36}$/i.test(contactId)) return new Response("from and to are required", { status: 400 });
  const r = await customerStatement(actorOf(u), contactId, { from, to, currency: sp.get("cur") ?? undefined });
  if (!r) return new Response("not found", { status: 404 });
  const m = r.plain;
  const rows = [
    ["التاريخ", "البيان", "الرقم", "عن فاتورة", `عليه (${r.currency})`, `له (${r.currency})`, `الرصيد (${r.currency})`],
    [from, "رصيد سابق", "", "", "", "", m(r.opening)],
    ...r.rows.map((x) => [x.date, KIND[x.kind], x.number, x.ref ?? "", x.debit ? m(x.debit) : "", x.credit ? m(x.credit) : "", m(x.balance)]),
    [to, "الرصيد", "", "", m(r.debit), m(r.credit), m(r.closing)],
  ];
  return new Response("\ufeff" + rows.map((x) => x.map(cell).join(",")).join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="statement-${from}-${to}.csv"` } });
}
