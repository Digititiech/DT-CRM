import { getTranslations } from "next-intl/server";
import { CustomerExistsError } from "./service";

/** Why a customer could not be added, in the reader's language. */
export async function addCustomerError(e: unknown): Promise<{ ok: false; error: string }> {
  if (e instanceof CustomerExistsError) return { ok: false, error: (await getTranslations("contacts"))("exists") };
  const m = e instanceof Error ? e.message : "error";
  return { ok: false, error: m === "invalid phone" ? (await getTranslations("phone"))("invalid") : m };
}
