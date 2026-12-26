import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/db/client";
import * as s from "@/db/schema";

/** A company's bookkeeping settings (Settings → General → Finance). */
export const financeSchema = z.object({
  vatRegistered: z.boolean(),
  trn: z.string().trim().max(30),
  defaultTaxRate: z.number().min(0).max(100),
  quotePrefix: z.string().trim().min(1).max(8).regex(/^[A-Za-z0-9-]+$/),
  invoicePrefix: z.string().trim().min(1).max(8).regex(/^[A-Za-z0-9-]+$/),
  creditPrefix: z.string().trim().min(1).max(8).regex(/^[A-Za-z0-9-]+$/),
  paymentTermsDays: z.number().int().min(0).max(365),
  quoteValidDays: z.number().int().min(1).max(365),
  notes: z.string().max(2000),
  terms: z.string().max(4000),
  bankDetails: z.string().max(1000),
  /** The company's own words sent with a document link on WhatsApp; empty = the link alone. */
  whatsappText: z.string().max(1000).default(""),
  deliveryPrefix: z.string().trim().min(1).max(8).regex(/^[A-Za-z0-9-]+$/).default("DN"),
  receiptPrefix: z.string().trim().min(1).max(8).regex(/^[A-Za-z0-9-]+$/).default("RC"),
  /** Printed on delivery notes (e.g. "inspect the goods on receipt"). */
  deliveryTerms: z.string().max(2000).default(""),
  /** Printed on payment receipts. */
  receiptNote: z.string().max(1000).default(""),
  /** How a customer may accept a quote / confirm a delivery from the link: signature, link button, or either. */
  quoteAcceptance: z.enum(["any", "signature", "link"]).default("any"),
  deliveryConfirm: z.enum(["any", "signature", "link"]).default("any"),
});
export type FinanceSettings = z.infer<typeof financeSchema>;
export const FINANCE_DEFAULTS: FinanceSettings = {
  vatRegistered: false,
  trn: "",
  defaultTaxRate: 5,
  quotePrefix: "QT",
  invoicePrefix: "INV",
  creditPrefix: "CN",
  paymentTermsDays: 7,
  quoteValidDays: 14,
  notes: "",
  terms: "",
  bankDetails: "",
  whatsappText: "",
  deliveryPrefix: "DN",
  receiptPrefix: "RC",
  deliveryTerms: "",
  receiptNote: "",
  quoteAcceptance: "any",
  deliveryConfirm: "any",
};
const KEY = "settings.finance";

export async function getFinanceSettings(tx: Tx): Promise<FinanceSettings> {
  const [r] = await tx.select().from(s.setting).where(eq(s.setting.key, KEY));
  return { ...FINANCE_DEFAULTS, ...((r?.value ?? {}) as Partial<FinanceSettings>) };
}

export async function saveFinanceSettings(tx: Tx, raw: unknown) {
  const v = financeSchema.parse(raw);
  const trn = v.trn.replace(/\s/g, "").toUpperCase();
  // UAE: 15 digits. Oman: OM followed by 10 digits.
  if (v.vatRegistered && !/^\d{15}$/.test(trn) && !/^OM\d{10}$/.test(trn)) throw new Error("a VAT-registered company needs its tax number (UAE: 15 digits, Oman: OM and 10 digits)");
  v.trn = trn;
  await tx.insert(s.setting).values({ key: KEY, value: v }).onConflictDoUpdate({ target: [s.setting.companyId, s.setting.key], set: { value: v } });
  return v;
}
