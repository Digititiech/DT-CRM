/**
 * Countries for the phone picker, Gulf first, then the countries most domestic
 * workers and customers come from, then the rest A–Z. `len` = national digits
 * without the trunk 0, used to check what was typed.
 */
export type Country = { iso: string; dial: string; ar: string; en: string; len: number[] };

export const COUNTRIES: Country[] = [
  { iso: "AE", dial: "971", ar: "الإمارات", en: "UAE", len: [9, 8] },
  { iso: "SA", dial: "966", ar: "السعودية", en: "Saudi Arabia", len: [9] },
  { iso: "OM", dial: "968", ar: "عُمان", en: "Oman", len: [8] },
  { iso: "QA", dial: "974", ar: "قطر", en: "Qatar", len: [8] },
  { iso: "BH", dial: "973", ar: "البحرين", en: "Bahrain", len: [8] },
  { iso: "KW", dial: "965", ar: "الكويت", en: "Kuwait", len: [8] },
  { iso: "EG", dial: "20", ar: "مصر", en: "Egypt", len: [10] },
  { iso: "JO", dial: "962", ar: "الأردن", en: "Jordan", len: [9] },
  { iso: "LB", dial: "961", ar: "لبنان", en: "Lebanon", len: [7, 8] },
  { iso: "SY", dial: "963", ar: "سوريا", en: "Syria", len: [9] },
  { iso: "IQ", dial: "964", ar: "العراق", en: "Iraq", len: [10] },
  { iso: "YE", dial: "967", ar: "اليمن", en: "Yemen", len: [9] },
  { iso: "SD", dial: "249", ar: "السودان", en: "Sudan", len: [9] },
  { iso: "MA", dial: "212", ar: "المغرب", en: "Morocco", len: [9] },
  { iso: "TN", dial: "216", ar: "تونس", en: "Tunisia", len: [8] },
  { iso: "DZ", dial: "213", ar: "الجزائر", en: "Algeria", len: [9] },
  { iso: "PH", dial: "63", ar: "الفلبين", en: "Philippines", len: [10] },
  { iso: "IN", dial: "91", ar: "الهند", en: "India", len: [10] },
  { iso: "PK", dial: "92", ar: "باكستان", en: "Pakistan", len: [10] },
  { iso: "BD", dial: "880", ar: "بنغلاديش", en: "Bangladesh", len: [10] },
  { iso: "LK", dial: "94", ar: "سريلانكا", en: "Sri Lanka", len: [9] },
  { iso: "NP", dial: "977", ar: "نيبال", en: "Nepal", len: [10] },
  { iso: "ID", dial: "62", ar: "إندونيسيا", en: "Indonesia", len: [9, 10, 11, 12] },
  { iso: "ET", dial: "251", ar: "إثيوبيا", en: "Ethiopia", len: [9] },
  { iso: "KE", dial: "254", ar: "كينيا", en: "Kenya", len: [9] },
  { iso: "UG", dial: "256", ar: "أوغندا", en: "Uganda", len: [9] },
  { iso: "GH", dial: "233", ar: "غانا", en: "Ghana", len: [9] },
  { iso: "NG", dial: "234", ar: "نيجيريا", en: "Nigeria", len: [10] },
  { iso: "MM", dial: "95", ar: "ميانمار", en: "Myanmar", len: [8, 9, 10] },
  { iso: "VN", dial: "84", ar: "فيتنام", en: "Vietnam", len: [9, 10] },
  { iso: "TH", dial: "66", ar: "تايلاند", en: "Thailand", len: [9] },
  { iso: "IR", dial: "98", ar: "إيران", en: "Iran", len: [10] },
  { iso: "TR", dial: "90", ar: "تركيا", en: "Türkiye", len: [10] },
  { iso: "GB", dial: "44", ar: "بريطانيا", en: "United Kingdom", len: [10] },
  { iso: "US", dial: "1", ar: "أمريكا / كندا", en: "USA / Canada", len: [10] },
  { iso: "DE", dial: "49", ar: "ألمانيا", en: "Germany", len: [10, 11] },
  { iso: "FR", dial: "33", ar: "فرنسا", en: "France", len: [9] },
  { iso: "RU", dial: "7", ar: "روسيا", en: "Russia", len: [10] },
  { iso: "CN", dial: "86", ar: "الصين", en: "China", len: [11] },
  { iso: "AU", dial: "61", ar: "أستراليا", en: "Australia", len: [9] },
];

/** Flag emoji from the ISO code. */
export const flag = (iso: string) => String.fromCodePoint(...[...iso].map((c) => 0x1f1a5 + c.charCodeAt(0)));

/** The country whose dialling code starts these international digits (longest match). */
export function countryOf(digits: string): Country | null {
  let best: Country | null = null;
  for (const c of COUNTRIES) if (digits.startsWith(c.dial) && (!best || c.dial.length > best.dial.length)) best = c;
  return best;
}

/**
 * What was typed → international digits, for the chosen country.
 * "+968 9123 4567" or "00968…" switch country by themselves; "050 123 4567"
 * with UAE drops the trunk 0. Returns null when it can't be a phone.
 */
export function normalizePhone(typed: string, dial = "971"): { digits: string; country: Country | null } | null {
  const raw = typed.trim();
  let d = raw.replace(/\D/g, "");
  if (!d) return null;
  if (raw.startsWith("+") || d.startsWith("00")) {
    if (d.startsWith("00")) d = d.slice(2);
  } else if (d.startsWith(dial) && d.length > dial.length + 6) {
    // Already international without "+".
  } else {
    const nat = d.replace(/^0+/, "");
    const chosen = COUNTRIES.find((c) => c.dial === dial);
    const other = countryOf(nat);
    // "96877438303" typed with UAE chosen is an Omani number written without "+",
    // not a UAE one: too long for the chosen country, the right length after another code.
    if (chosen && !chosen.len.includes(nat.length) && other && other.dial !== dial && other.len.includes(nat.length - other.dial.length)) d = nat;
    else d = dial + nat;
  }
  if (d.length < 8 || d.length > 15) return null;
  return { digits: d, country: countryOf(d) };
}

/** Splits stored digits back into country + national part for editing. */
export function splitPhone(digits: string | null | undefined, fallback = "971") {
  const c = digits ? countryOf(digits) : null;
  const country = c ?? COUNTRIES.find((x) => x.dial === fallback)!;
  return { country, national: digits && c ? digits.slice(c.dial.length) : (digits ?? "") };
}
