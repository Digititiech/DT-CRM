import { notFound, redirect } from "next/navigation";
import { requireFeature } from "@/lib/guard";
import { actorOf } from "@/lib/auth";
import { getDoc } from "@/lib/finance/service";
import { DocEditor } from "../../../_ui/editor";
import { editorData } from "../../../_ui/editor-data";

export default async function EditDoc({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireFeature("finance", "write");
  const { id } = await params;
  const a = actorOf(user);
  const r = await getDoc(a, id).catch(() => null);
  if (!r) notFound();
  if (r.doc.status !== "draft" || r.doc.kind === "credit_note") redirect(`/finance/docs/${id}`);
  const d = await editorData(a, { contactId: r.doc.contactId, workItemId: r.doc.workItemId });
  const n = (v: string) => String(Number(v));
  return (
    <DocEditor
      init={{
        id,
        kind: r.doc.kind as "quote" | "invoice",
        customer: d.customer,
        workItemId: r.doc.workItemId,
        cardTitle: d.cardTitle,
        lines: r.lines.map((l) => ({ description: l.description, qty: n(l.qty), unitPrice: n(l.unitPrice), off: Number(l.discountAmount) > 0 ? ("amount" as const) : ("pct" as const), discount: Number(l.discountAmount) > 0 ? n(l.discountAmount) : Number(l.discountPct) ? n(l.discountPct) : "", taxRate: n(l.taxRate), itemId: l.itemId })),
        issueDate: r.doc.issueDate ?? "",
        dueDate: r.doc.dueDate ?? "",
        validUntil: r.doc.validUntil ?? "",
        notes: r.doc.notes ?? "",
        terms: r.doc.terms ?? "",
        buyerTrn: r.doc.buyer.trn ?? "",
        buyerAddress: r.doc.buyer.address ?? "",
        discount: { kind: r.doc.discountKind, value: Number(r.doc.discountValue) ? n(r.doc.discountValue) : "" },
        discountReason: r.doc.discountReason ?? "",
      }}
      items={d.items}
      taxed={d.taxed}
      defaultRate={d.defaultRate}
      currency={d.currency}
      gaps={d.gaps}
      vatUnset={d.vatUnset}
      rule={{ cap: d.cap, okPct: r.doc.discountState === "approved" ? Number(r.doc.discountOkPct) : null }}
      admin={user.role === "admin"}
    />
  );
}
