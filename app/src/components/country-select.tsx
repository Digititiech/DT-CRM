import { COUNTRY, COUNTRY_CODES, type CountryCode } from "@/lib/settings/country";

/** The company's country, with the currency it brings. */
export function CountrySelect({ locale, className, ...p }: { locale: string } & React.ComponentProps<"select">) {
  return (
    <select name="country" {...p} className={className}>
      {COUNTRY_CODES.map((c: CountryCode) => (
        <option key={c} value={c}>{locale === "en" ? COUNTRY[c].en : COUNTRY[c].ar}{c === "OTHER" ? "" : ` (${COUNTRY[c].currency})`}</option>
      ))}
    </select>
  );
}
