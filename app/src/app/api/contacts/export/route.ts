import { getSessionUser } from "@/lib/auth";
import { actorOf } from "@/lib/session";
import { hasExtra } from "@/lib/permissions/features";
import { exportContactsCsv, type ContactView } from "@/lib/contacts/list";
import { userNames } from "@/lib/work/service";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";

/** CSV export of the filtered customers. Needs the contacts "export" permission (admins always). Audited. */
export async function GET(req: Request) {
  const u = await getSessionUser();
  if (!u?.companyId) return new Response("unauthorized", { status: 401 });
  if (u.role !== "admin" && !hasExtra(u, u.companyFeatures, "contacts", "export")) return new Response("forbidden", { status: 403 });
  const p = new URL(req.url).searchParams;
  const actor = actorOf(u);
  const people = new Map((await userNames(actor)).map((x) => [x.id, x.name]));
  const filter = {
    view: (p.get("view") ?? "all") as ContactView,
    q: p.get("q") ?? "",
    tag: p.get("tag"),
    owner: p.get("owner"),
    number: p.get("number"),
    activeDays: p.get("days") ? Number(p.get("days")) : null,
    rules: p.get("rules"),
  };
  const csv = await exportContactsCsv(actor, filter, (id) => (id ? (people.get(id) ?? "") : ""));
  await withActor(actor, (tx) => tx.insert(s.auditLog).values({ actorUserId: u.id, entity: "contact", entityId: "export", action: "exported", data: filter }));
  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="customers-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" },
  });
}
