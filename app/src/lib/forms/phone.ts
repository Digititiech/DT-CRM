import { normalizePhone } from "@/lib/phone/countries";

/**
 * Turns what people type into international digits, for the company's country:
 * 050 123 4567 → 971501234567 in the UAE, 9123 4567 → 96891234567 in Oman; +971 50… and 00971… stay as they are.
 */
export function toInternational(input: string, country = "971") {
  let d = input.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (country === "971" && /^05\d{8}$/.test(d)) d = "971" + d.slice(1);
  else if (country === "971" && /^5\d{8}$/.test(d)) d = "971" + d;
  else if (country !== "971") return d ? (normalizePhone(input, country)?.digits ?? null) : null;
  if (d.length < 8 || d.length > 15) return null;
  return d;
}
