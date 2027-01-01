import { eq } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";
import { getCompanySettings } from "@/lib/settings/company";
import { getFinanceSettings } from "@/lib/finance/settings";
import { financeGaps } from "@/lib/finance/readiness";
import { discountCap } from "@/lib/finance/discount";
import { listItems } from "@/lib/finance/service";

/** What the editor needs from the server: catalog, VAT and currency, and the customer/card when preset. */
export async function editorData(a: Actor, preset: { contactId?: string | null; workItemId?: string | null }) {
  const items = await listItems(a);
  return withActor(a, async (tx) => {
    const [cs, fin] = [await getCompanySettings(tx), await getFinanceSettings(tx)];
    let customer: { id: string; name: string | null; phone: string } | null = null;
    let cardTitle: string | null = null;
    let contactId = preset.contactId ?? null;
    if (preset.workItemId) {
      const [w] = await tx.select({ title: s.workItem.title, contactId: s.workItem.contactId }).from(s.workItem).where(eq(s.workItem.id, preset.workItemId));
      if (w) {
        cardTitle = w.title;
        contactId ??= w.contactId;
      }
    }
    if (contactId) {
      const [c] = await tx.select({ id: s.contact.id, name: s.contact.name, phone: s.contact.phone }).from(s.contact).where(eq(s.contact.id, contactId));
      customer = c ?? null;
    }
    return {
      items: items.map((i) => ({ id: i.id, name: i.name, description: i.description, price: i.price, taxRate: i.taxRate, unit: i.unit })),
      taxed: fin.vatRegistered,
      defaultRate: fin.vatRegistered ? fin.defaultTaxRate : 0,
      currency: cs.region.currency,
      fin,
      gaps: await financeGaps(tx),
      vatUnset: fin.vatStatus === "unset",
      cap: await discountCap(tx, a),
      customer,
      cardTitle,
    };
  });
}
