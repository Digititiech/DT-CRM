import { getLocale, getMessages, getTimeZone } from "next-intl/server";
import { eq } from "drizzle-orm";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { actorOf, getSessionUser } from "@/lib/auth";
import { COUNTRY, COUNTRY_CODES, countryOfCurrency, type CountryCode } from "@/lib/settings/country";
import { asDateFormat, dates, DEFAULT_DATE_FORMAT, type DateFormat } from "@/lib/dates";

/** The same for async server components. `format`: the company's own, on a page its customers open. */
export async function getDates(format?: DateFormat) {
  return dates({ format: format ?? asDateFormat((await getMessages() as { _dateFormat?: string })._dateFormat), locale: await getLocale(), timeZone: await getTimeZone() });
}

export type CompanyLocale = { dateFormat: DateFormat; currency: string; dial: string };
const VISITOR: CompanyLocale = { dateFormat: DEFAULT_DATE_FORMAT, currency: "AED", dial: "971" };

/** Date form, currency and phone code of the signed-in person's company; the defaults for visitors and platform pages. */
export async function companyLocale(): Promise<CompanyLocale> {
  try {
    const u = await getSessionUser();
    if (!u?.companyId) return VISITOR;
    const [r] = await withActor(actorOf(u as Parameters<typeof actorOf>[0]), (tx) => tx.select({ v: s.setting.value }).from(s.setting).where(eq(s.setting.key, "settings.region")));
    const v = (r?.v ?? {}) as { dateFormat?: string; currency?: string; country?: string };
    const currency = v.currency ?? VISITOR.currency;
    const country = (COUNTRY_CODES as readonly string[]).includes(v.country ?? "") ? (v.country as CountryCode) : countryOfCurrency(currency);
    return { dateFormat: asDateFormat(v.dateFormat), currency, dial: COUNTRY[country].dial };
  } catch {
    return VISITOR;
  }
}

/** The company's currency in async server components. */
export async function getCurrency(): Promise<string> {
  return ((await getMessages()) as { _currency?: string })._currency ?? VISITOR.currency;
}
