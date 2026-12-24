import { notFound } from "next/navigation";
import { actorOf, requireUser } from "@/lib/auth";
import { listTypesForAdmin } from "@/lib/work/types-admin";
import { TypeEditor } from "./type-editor";

export default async function EditType({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const u = await requireUser();
  const types = await listTypesForAdmin(actorOf(u));
  const t = key === "new" ? null : types.find((x) => x.key === key);
  if (key !== "new" && !t) notFound();
  return (
    <TypeEditor
      typeKey={t?.key ?? null}
      counts={t?.perStage ?? {}}
      initial={
        t
          ? { nameAr: t.nameAr, nameEn: t.nameEn, stages: t.stages, fields: t.fields, rules: t.rules }
          : { nameAr: "", nameEn: "", stages: [{ nameAr: "جديد", nameEn: "New" }, { nameAr: "قيد التنفيذ", nameEn: "In progress" }, { nameAr: "مكتمل", nameEn: "Done" }], fields: [], rules: { statuses: ["won", "lost"], lostNeedsReason: true, abandonedReasons: [] } }
      }
    />
  );
}
