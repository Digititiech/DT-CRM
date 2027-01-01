import { requireFeature } from "@/lib/guard";
import { actorOf } from "@/lib/auth";
import { DocEditor } from "../_ui/editor";
import { editorData } from "../_ui/editor-data";

const id = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined);

export default async function NewDoc({ searchParams }: { searchParams: Promise<{ kind?: string; contact?: string; card?: string }> }) {
  const user = await requireFeature("finance", "write");
  const sp = await searchParams;
  const kind = sp.kind === "invoice" ? "invoice" : "quote";
  const d = await editorData(actorOf(user), { contactId: id(sp.contact), workItemId: id(sp.card) });
  return (
    <DocEditor
      init={{ kind, customer: d.customer, workItemId: d.cardTitle !== null ? sp.card ?? null : null, cardTitle: d.cardTitle, lines: [], issueDate: "", dueDate: "", validUntil: "", notes: d.fin.notes, terms: d.fin.terms, buyerTrn: "", buyerAddress: "", discount: { kind: "pct", value: "" }, discountReason: "" }}
      vatUnset={d.vatUnset}
      rule={{ cap: d.cap, okPct: null }}
      items={d.items}
      taxed={d.taxed}
      defaultRate={d.defaultRate}
      currency={d.currency}
      gaps={d.gaps}
      admin={user.role === "admin"}
    />
  );
}
