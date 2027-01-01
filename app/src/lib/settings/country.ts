/**
 * What follows from a company's country: currency, time zone, phone code, VAT rate and the shape of its tax
 * number. No imports: client components use it. "OTHER" leaves the currency and tax number free.
 */
export const COUNTRY_CODES = ["AE", "OM", "SA", "QA", "KW", "BH", "OTHER"] as const;
export type CountryCode = (typeof COUNTRY_CODES)[number];
export type CountryRule = { ar: string; en: string; currency: string; timeZone: string; dial: string; /** Standard VAT %, 0 = no VAT there. */ vat: number; trn: RegExp | null; trnAr: string; trnEn: string; trnExample: string };

const d15 = { trn: /^\d{15}$/, trnAr: "15 رقماً", trnEn: "15 digits", trnExample: "100123456700003" };
export const COUNTRY: Record<CountryCode, CountryRule> = {
  AE: { ar: "الإمارات", en: "UAE", currency: "AED", timeZone: "Asia/Dubai", dial: "971", vat: 5, ...d15 },
  OM: { ar: "سلطنة عُمان", en: "Oman", currency: "OMR", timeZone: "Asia/Muscat", dial: "968", vat: 5, trn: /^OM\d{10}$/, trnAr: "OM ثم 10 أرقام", trnEn: "OM and 10 digits", trnExample: "OM1100012345" },
  SA: { ar: "السعودية", en: "Saudi Arabia", currency: "SAR", timeZone: "Asia/Riyadh", dial: "966", vat: 15, trn: /^3\d{13}3$/, trnAr: "15 رقماً تبدأ بـ 3 وتنتهي بـ 3", trnEn: "15 digits, starting and ending with 3", trnExample: "300012345600003" },
  QA: { ar: "قطر", en: "Qatar", currency: "QAR", timeZone: "Asia/Qatar", dial: "974", vat: 0, trn: null, trnAr: "", trnEn: "", trnExample: "" },
  KW: { ar: "الكويت", en: "Kuwait", currency: "KWD", timeZone: "Asia/Kuwait", dial: "965", vat: 0, trn: null, trnAr: "", trnEn: "", trnExample: "" },
  BH: { ar: "البحرين", en: "Bahrain", currency: "BHD", timeZone: "Asia/Bahrain", dial: "973", vat: 10, ...d15, trnExample: "200012345600002" },
  OTHER: { ar: "دولة أخرى", en: "Another country", currency: "USD", timeZone: "Asia/Dubai", dial: "971", vat: 0, trn: null, trnAr: "", trnEn: "", trnExample: "" },
};

/** A company saved before the country existed: read from its currency. */
export function countryOfCurrency(currency: string | undefined): CountryCode {
  return COUNTRY_CODES.find((c) => c !== "OTHER" && COUNTRY[c].currency === currency) ?? "OTHER";
}
export const cleanTrn = (v: string) => v.replace(/[\s-]/g, "").toUpperCase();
export const trnOk = (trn: string, c: CountryCode) => (COUNTRY[c].trn ? COUNTRY[c].trn.test(trn) : trn.length >= 5);
