import { redirect } from "next/navigation";
import { withActor } from "@/db/client";
import { actorOf } from "@/lib/auth";
import { abilities, requireFeature } from "@/lib/guard";
import { getFinanceSettings } from "@/lib/finance/settings";
import { getCompanySettings } from "@/lib/settings/company";
import { SetupForm } from "./setup-form";

/** Everything a first quote or invoice needs, on one page. Nothing is issued until it is complete. */
export default async function FinanceSetup({ searchParams }: { searchParams: Promise<{ back?: string }> }) {
  const user = await requireFeature("finance", "write");
  if (user.role !== "admin") redirect("/finance");
  const back = (await searchParams).back ?? "";
  const { cs, fin } = await withActor(actorOf(user), async (tx) => ({ cs: await getCompanySettings(tx), fin: await getFinanceSettings(tx) }));
  return (
    <SetupForm
      back={/^\/finance(\/|$)/.test(back) ? back : "/finance"}
      company={abilities(user).can("company", "write")}
      init={{ country: cs.region.country, currency: cs.region.currency, legalNameAr: cs.company.legalNameAr, legalNameEn: cs.company.legalNameEn, vatStatus: fin.vatStatus, trn: fin.trn, rate: fin.defaultTaxRate, quotePrefix: fin.quotePrefix, invoicePrefix: fin.invoicePrefix, creditPrefix: fin.creditPrefix, discountCap: fin.discountCap ?? 0 }}
    />
  );
}
