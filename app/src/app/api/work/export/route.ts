import { isoDay, writeDay } from "@/lib/dates";
import { getCurrency, getDates } from "@/lib/dates-server";
import { getLocale } from "next-intl/server";
import { getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { actorOf } from "@/lib/session";
import { hasExtra } from "@/lib/permissions/features";
import { exportCards } from "@/lib/work/bulk";
import { boardWhere, type BoardQuery } from "@/lib/work/board";
import { fieldText } from "@/components/fields/field-inputs";
import type { FieldDef } from "@/lib/work/defaults";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";

const cell = (v: unknown) => {
  const x = v == null ? "" : String(v);
  return /[",\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x;
};

/** Cards as CSV (Excel, Arabic): the picked ones (?ids=) or every card in the board's filters. Audited. */
export async function GET(req: Request) {
  const u = await getSessionUser();
  if (!u?.companyId) return new Response("unauthorized", { status: 401 });
  if (!hasExtra(u, u.companyFeatures, "work", "export")) return new Response("forbidden", { status: 403 });
  const p = new URL(req.url).searchParams;
  const cur = await getCurrency();
  const typeKey = p.get("type") ?? "";
  const ids = p.get("ids") ? p.get("ids")!.split(",").filter((x) => /^[0-9a-f-]{36}$/.test(x)) : null;
  const status = p.get("status") ?? "open";
  const q: BoardQuery = {
    typeKey,
    assignee: p.get("assignee"),
    status: (["open", "won", "lost", "abandoned", "closed", "all"].includes(status) ? status : "open") as BoardQuery["status"],
    q: p.get("q") ?? "",
    from: p.get("from"),
    to: p.get("to"),
    dateBy: p.get("dateBy") === "activity" ? "activity" : "created",
    archived: p.get("archived") === "1",
  };
  const actor = actorOf(u);
  const locale = await getLocale();
  const t = await getTranslations("work");
  const dt = await getDates();
  // Plain characters only: a spreadsheet has to see a date here.
  const at = (d: Date | null) => (d ? `${writeDay(isoDay(d, "Asia/Dubai"), dt.format)} ${new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", hour: "2-digit", minute: "2-digit" }).format(d)}` : "");
  const { type, rows } = await exportCards(actor, typeKey, ids, (typeId) => boardWhere(actor, typeId, q));
  const fields = (type.fields as FieldDef[]).filter((f) => f.type !== "file");
  const stage = new Map((type.stages as { key: string; nameAr: string; nameEn: string }[]).map((x) => [x.key, locale === "en" ? x.nameEn : x.nameAr]));
  const head = [t("export.ref"), t("export.title"), t("export.customer"), t("export.phone"), t("export.stage"), t("export.status"), t("export.reason"), t("export.assignee"), t("export.created"), t("export.activity"), ...fields.map((f) => (locale === "en" ? f.labelEn : f.labelAr))];
  const body = rows.map((r) => [
    r.ref, r.title, r.contactName, `+${r.contactPhone}`, stage.get(r.stage) ?? r.stage, t(`statuses.${r.status as "open"}`), r.reason, r.assignee, at(r.createdAt), at(r.lastActivityAt),
    ...fields.map((f) => fieldText(f, (r.data as Record<string, unknown>)[f.key], locale, dt.format, cur)),
  ]);
  await withActor(actor, (tx) => tx.insert(s.auditLog).values({ actorUserId: u.id, entity: "work_item", entityId: typeKey, action: "exported", data: { n: rows.length, picked: !!ids } }));
  const csv = "\uFEFF" + [head, ...body].map((r) => r.map(cell).join(",")).join("\r\n");
  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="cards-${typeKey}-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" },
  });
}
