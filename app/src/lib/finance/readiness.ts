import type { Tx } from "@/db/client";
import { getCompanySettings } from "@/lib/settings/company";
import { trnOk } from "@/lib/settings/country";
import { getFinanceSettings } from "./settings";

/** What a company must fill in before its first quote or invoice goes out (owner's review, 2027-01-01). */
export type SetupGap = "legal_name" | "vat_status" | "trn" | "tax_rate";

export async function financeGaps(tx: Tx): Promise<SetupGap[]> {
  const [cs, fin] = [await getCompanySettings(tx), await getFinanceSettings(tx)];
  const gaps: SetupGap[] = [];
  if (!cs.company.legalNameAr.trim() && !cs.company.legalNameEn.trim()) gaps.push("legal_name");
  if (fin.vatStatus === "unset") gaps.push("vat_status");
  if (fin.vatStatus === "registered" && !trnOk(fin.trn, cs.region.country)) gaps.push("trn");
  if (fin.vatStatus === "registered" && !(fin.defaultTaxRate > 0)) gaps.push("tax_rate");
  return gaps;
}
