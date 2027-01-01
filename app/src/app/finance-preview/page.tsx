import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { withActor } from "@/db/client";
import type * as s from "@/db/schema";
import { actorOf } from "@/lib/auth";
import { requireFeature } from "@/lib/guard";
import { designFor } from "@/lib/finance/service";
import { designFromQuery } from "@/lib/finance/design";
import { getCompanySettings } from "@/lib/settings/company";
import { DocSheet } from "@/app/(app)/finance/_ui/doc-sheet";
import { ReceiptSheet } from "@/app/(app)/finance/_ui/receipt-sheet";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

type Doc = typeof s.finDoc.$inferSelect;
type Line = typeof s.finDocLine.$inferSelect;

/**
 * Live preview of the document design (Settings → Finance), with invented sample data and the
 * company's own details. Shown in a frame; the design comes from the address while editing.
 */
export default async function Preview({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireFeature("finance");
  const a = actorOf(user);
  const q = await searchParams;
  const { design: saved, fin } = await designFor(a);
  const design = designFromQuery(saved, q);
  const cs = await withActor(a, (tx) => getCompanySettings(tx));
  const locale = await getLocale();
  const kind = (["quote", "invoice", "delivery", "receipt"] as const).find((k) => k === q.kind) ?? "invoice";
  const cur = cs.region.currency;
  const now = new Date();
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: cs.region.timeZone }).format(now);
  const taxed = fin.vatRegistered;
  const seller = { name: cs.company.legalNameAr || cs.company.legalNameEn || "شركتك", nameEn: cs.company.legalNameEn || "", trn: taxed ? fin.trn : "", address: cs.company.address || "", phone: cs.company.phone || "", email: cs.company.email || "", logo: cs.company.logo || "", bank: fin.bankDetails };
  const rate = taxed ? fin.defaultTaxRate : 0;
  const sample: [string, number, number][] = [["خدمة استشارية — الباقة الأساسية", 1, 1500], ["تركيب وتشغيل في الموقع", 2, 350], ["متابعة شهرية (3 أشهر)", 3, 200]];
  const net = sample.reduce((n, [, qty, p]) => n + qty * p, 0);
  const tax = Math.round(net * rate) / 100;
  const doc = {
    id: "preview", companyId: user.companyId, kind: kind === "receipt" ? "invoice" : kind, number: `${kind === "quote" ? fin.quotePrefix : kind === "delivery" ? fin.deliveryPrefix : fin.invoicePrefix}-${day.slice(0, 4)}-0007`,
    status: kind === "quote" ? "sent" : "issued", contactId: null, workItemId: null, sourceDocId: null,
    buyer: { name: "عميل تجريبي", phone: "971500000000", email: "", trn: "", address: "أبوظبي" }, seller,
    issueDate: day, dueDate: day, validUntil: day, currency: cur, taxInvoice: taxed,
    subtotal: String(net), discountTotal: "0", discountKind: "pct", discountValue: "0", docDiscount: "0", discountReason: null, discountState: null, discountOkPct: null, discountAskedBy: null, discountAskedAt: null, discountDecidedBy: null, discountDecidedAt: null, discountNote: null, taxTotal: String(tax), total: String(net + tax), paidTotal: kind === "receipt" ? String(net / 2) : "0",
    notes: null, terms: (kind === "delivery" ? fin.deliveryTerms : fin.terms) || null, publicToken: "preview", sentAt: null, viewedAt: null,
    acceptedAt: null, acceptedBy: null, acceptedMethod: null, acceptedSignature: null, rejectedAt: null, rejectReason: null, deliveredAt: null, deliveryNote: null,
    voidedAt: null, voidReason: null, overdueAt: null, createdBy: null, createdAt: now, updatedAt: now,
  } as Doc;
  const lines = sample.map(([description, qty, p], i) => ({ id: `l${i}`, companyId: user.companyId, docId: "preview", position: i, itemId: null, description, qty: String(qty), unitPrice: String(p), discountPct: "0", discountAmount: "0", taxRate: String(rate), net: String(qty * p), tax: String(Math.round(qty * p * rate) / 100), sourceLineId: null })) as Line[];
  const assets = { logo: "/api/finance/asset/logo", stamp: design.stamp ? `/api/finance/asset/stamp?v=${encodeURIComponent(design.stamp.slice(-16))}` : null };
  return (
    <main className="min-h-screen bg-gray-100 p-4">
      {kind === "receipt" ? (
        <ReceiptSheet
          payment={{ id: "p", companyId: user.companyId, docId: "preview", amount: String(net / 2), date: day, method: "bank_transfer", reference: "TRX-1029", accountId: "a", note: null, createdBy: null, createdAt: now, voidedAt: null, voidReason: null, number: `${fin.receiptPrefix}-${day.slice(0, 4)}-0003`, publicToken: "preview" }}
          doc={doc}
          receivedBy={user.name ?? null}
          note={fin.receiptNote}
          locale={locale}
          design={design}
          assets={assets}
        />
      ) : (
        <DocSheet doc={doc} lines={lines} locale={locale} sourceNumber={kind === "delivery" ? `${fin.invoicePrefix}-${day.slice(0, 4)}-0007` : null} design={design} assets={assets} />
      )}
    </main>
  );
}
