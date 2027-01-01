/**
 * Money in integer minor units, per currency (no floating point anywhere in totals).
 * AED/SAR/QAR/USD have 2 decimals; OMR/KWD/BHD have 3. No imports: client code uses it.
 */
export const DECIMALS: Record<string, number> = { AED: 2, SAR: 2, QAR: 2, USD: 2, EUR: 2, EGP: 2, OMR: 3, KWD: 3, BHD: 3 };
export const decimalsOf = (cur: string) => DECIMALS[cur] ?? 2;

/** "12.5" / 12.5 → minor units for the currency (half away from zero). */
export function toMinor(v: string | number | null | undefined, cur: string): number {
  if (v === null || v === undefined || v === "") return 0;
  const s = typeof v === "number" ? v.toString() : v.replace(/[,\s]/g, "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error(`not a number: ${v}`);
  const d = decimalsOf(cur);
  const neg = s.startsWith("-");
  const [i, f = ""] = s.replace("-", "").split(".");
  const frac = (f + "0".repeat(d + 1)).slice(0, d + 1);
  let n = Number(i) * 10 ** d + Number(frac.slice(0, d) || 0);
  if (Number(frac[d]) >= 5) n += 1;
  return neg ? -n : n;
}

/** Minor units → plain decimal string ("1234.500") for the database. */
export function fromMinor(n: number, cur: string): string {
  const d = decimalsOf(cur);
  const neg = n < 0;
  const a = Math.abs(Math.round(n));
  const s = `${Math.floor(a / 10 ** d)}${d ? "." + String(a % 10 ** d).padStart(d, "0") : ""}`;
  return neg ? `-${s}` : s;
}

/** The short sign used beside an amount: "ر.ع" / "OMR". */
export const currencySign = (cur: string, locale: string) => (locale === "en" ? cur : (SIGN[cur] ?? cur));
const SIGN: Record<string, string> = { AED: "د.إ", OMR: "ر.ع", SAR: "ر.س", QAR: "ر.ق", KWD: "د.ك", BHD: "د.ب", USD: "$" };

/** For people: "1,234.50 د.إ" / "AED 1,234.50". */
export function formatMoney(n: number, cur: string, locale: "ar" | "en" = "ar") {
  const d = decimalsOf(cur);
  const num = ((n || 0) / 10 ** d).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  return locale === "ar" ? `${num}\u00a0${currencySign(cur, "ar")}` : `${cur}\u00a0${num}`;
}

export type LineIn = { qty: string | number; unitPrice: string | number; discountPct?: string | number; taxRate?: string | number };
export type LineOut = { net: number; tax: number; gross: number; discount: number };

const rate = (v: string | number | undefined) => (v === undefined || v === "" ? 0 : Number(v));

/**
 * One line: gross = qty × price, discount = gross × pct, net = gross − discount, tax = net × rate.
 * Each value is rounded to the currency's minor unit, line by line (as invoices print it).
 */
export function calcLine(l: LineIn, cur: string, taxed: boolean): LineOut {
  const qtyMilli = Math.round(Number(l.qty) * 1000);
  if (!Number.isFinite(qtyMilli) || qtyMilli <= 0) throw new Error("quantity must be more than zero");
  const price = toMinor(l.unitPrice, cur);
  if (price < 0) throw new Error("price cannot be negative");
  const disc = rate(l.discountPct);
  if (disc < 0 || disc > 100) throw new Error("discount must be between 0 and 100%");
  const tr = taxed ? rate(l.taxRate) : 0;
  if (tr < 0 || tr > 100) throw new Error("tax rate must be between 0 and 100%");
  const gross = Math.round((price * qtyMilli) / 1000);
  const discount = Math.round((gross * disc) / 100);
  const net = gross - discount;
  const tax = Math.round((net * tr) / 100);
  return { gross, discount, net, tax };
}

export function calcTotals(lines: LineIn[], cur: string, taxed: boolean) {
  const out = lines.map((l) => calcLine(l, cur, taxed));
  const subtotal = out.reduce((a, l) => a + l.gross, 0);
  const discount = out.reduce((a, l) => a + l.discount, 0);
  const tax = out.reduce((a, l) => a + l.tax, 0);
  const net = subtotal - discount;
  return { lines: out, subtotal, discount, net, tax, total: net + tax };
}
