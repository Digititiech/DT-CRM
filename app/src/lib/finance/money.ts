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

/** A line's discount is a percentage or, when `discountAmount` is above zero, a fixed amount off the whole line. */
export type LineIn = { qty: string | number; unitPrice: string | number; discountPct?: string | number; discountAmount?: string | number; taxRate?: string | number };
/** `net` is after the line's own discount; `share` is its part of the discount on the whole document; tax is on net − share. */
export type LineOut = { net: number; share: number; tax: number; gross: number; discount: number };
export type DocDiscount = { kind: "pct" | "amount"; value: string | number } | null | undefined;

const rate = (v: string | number | undefined) => (v === undefined || v === "" ? 0 : Number(v));

/** One line before tax: gross = qty × price, minus its own discount. Rounded to the currency's minor unit. */
function lineNet(l: LineIn, cur: string) {
  const qtyMilli = Math.round(Number(l.qty) * 1000);
  if (!Number.isFinite(qtyMilli) || qtyMilli <= 0) throw new Error("quantity must be more than zero");
  const price = toMinor(l.unitPrice, cur);
  if (price < 0) throw new Error("price cannot be negative");
  const gross = Math.round((price * qtyMilli) / 1000);
  const fixed = toMinor(l.discountAmount, cur);
  if (fixed < 0) throw new Error("discount cannot be negative");
  if (fixed > gross) throw new Error("discount is more than the line");
  const pct = rate(l.discountPct);
  if (!(pct >= 0 && pct <= 100)) throw new Error("discount must be between 0 and 100%");
  const discount = fixed > 0 ? fixed : Math.round((gross * pct) / 100);
  return { gross, discount, net: gross - discount };
}

/** Splits an amount over the lines by their size, to the last minor unit (the biggest remainders take what is left). */
function split(amount: number, nets: number[]): number[] {
  const sum = nets.reduce((a, n) => a + n, 0);
  if (!amount || !sum) return nets.map(() => 0);
  const exact = nets.map((n) => (amount * n) / sum);
  const out = exact.map(Math.floor);
  let left = amount - out.reduce((a, n) => a + n, 0);
  for (const i of exact.map((e, i) => [e - Math.floor(e), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((x) => x[1])) {
    if (left <= 0) break;
    out[i] += 1;
    left -= 1;
  }
  return out;
}

/**
 * The document's figures, in this order (order of 2027-01-02): each line's own discount, then the discount on the
 * whole document spread over the lines, then tax, line by line, on what is left.
 */
export function calcTotals(lines: LineIn[], cur: string, taxed: boolean, off?: DocDiscount) {
  const base = lines.map((l) => lineNet(l, cur));
  const subtotal = base.reduce((a, l) => a + l.gross, 0);
  const lineDiscount = base.reduce((a, l) => a + l.discount, 0);
  const before = subtotal - lineDiscount;
  let docDiscount = 0;
  if (off?.kind === "amount") {
    docDiscount = toMinor(off.value, cur);
    if (docDiscount < 0) throw new Error("discount cannot be negative");
    if (docDiscount > before) throw new Error("discount is more than the total");
  } else if (off) {
    const pct = rate(off.value);
    if (!(pct >= 0 && pct <= 100)) throw new Error("discount must be between 0 and 100%");
    docDiscount = Math.round((before * pct) / 100);
  }
  const shares = split(docDiscount, base.map((l) => l.net));
  const out: LineOut[] = base.map((l, i) => {
    const tr = taxed ? rate(lines[i].taxRate) : 0;
    if (!(tr >= 0 && tr <= 100)) throw new Error("tax rate must be between 0 and 100%");
    return { ...l, share: shares[i], tax: Math.round(((l.net - shares[i]) * tr) / 100) };
  });
  const discount = lineDiscount + docDiscount;
  const net = subtotal - discount;
  const tax = out.reduce((a, l) => a + l.tax, 0);
  /** All discounts together as a percentage of the prices: what an employee's cap is compared with. */
  const discountPct = subtotal ? (discount * 100) / subtotal : 0;
  return { lines: out, subtotal, lineDiscount, docDiscount, discount, discountPct, net, tax, total: net + tax };
}
