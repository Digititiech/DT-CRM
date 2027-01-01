import { writeDay } from "@/lib/dates";
import { offerRunning, type Plan } from "@/lib/platform/plans";
import type { SiteData } from "./shell";

export const isPriced = (sold: SiteData["sold"]) => sold.some((p) => p.pricing.monthly !== null || p.pricing.yearly !== null);

/** The packages side by side, as the platform admin set them. */
export function PlansTable({ data: { lang, w, sold } }: { data: SiteData }) {
  const money = (n: number, cur: string) => new Intl.NumberFormat(lang === "en" ? "en-AE" : "ar-AE-u-nu-latn", { style: "currency", currency: cur, minimumFractionDigits: 0 }).format(n);
  const price = (p: Plan) => {
    const x = p.pricing, on = offerRunning(x);
    const rows = (["monthly", "yearly"] as const).map((k) => ({ k, full: x[k], now: (on ? x.offer[k] : null) ?? x[k] })).filter((r) => r.now !== null);
    if (!rows.length) return w.plans.onAsk;
    return (
      <>
        {rows.map((r) => (
          <span key={r.k} className="st-price">
            {r.now !== r.full && r.full !== null && <s>{money(r.full, x.currency)}</s>} <b>{money(r.now!, x.currency)}</b> {r.k === "monthly" ? w.plans.month : w.plans.year}
          </span>
        ))}
        {on && (x.offer.label || x.offer.endsOn) && <small>{[x.offer.label, x.offer.endsOn && w.plans.until.replace("{d}", writeDay(x.offer.endsOn))].filter(Boolean).join(" ")}</small>}
      </>
    );
  };
  const priced = isPriced(sold);
  const extras = sold.some((p) => p.pricing.extraNumber !== null && p.pricing.extraUser !== null);

  return (
    <>
      <div className="st-scroll" tabIndex={0} role="region" aria-label={w.plans.all}>
        <table>
          <thead>
            <tr><td />{sold.map((p) => <th key={p.key} scope="col">{p.name}</th>)}</tr>
          </thead>
          <tbody>
            {priced && <tr><th scope="row">{w.plans.price}</th>{sold.map((p) => <td key={p.key}>{price(p)}</td>)}</tr>}
            <tr><th scope="row">{w.plans.numbers}</th>{sold.map((p) => <td key={p.key}><b>{p.limits.numbers ?? w.plans.noLimit}</b></td>)}</tr>
            <tr><th scope="row">{w.plans.users}</th>{sold.map((p) => <td key={p.key}><b>{p.limits.users ?? w.plans.noLimit}</b></td>)}</tr>
            {extras && <tr><th scope="row">{w.plans.more}</th>{sold.map((p) => <td key={p.key}>{p.pricing.extraNumber !== null && p.pricing.extraUser !== null ? w.plans.extra.replace("{n}", money(p.pricing.extraNumber, p.pricing.currency)).replace("{u}", money(p.pricing.extraUser, p.pricing.currency)) : ""}</td>)}</tr>}
            {w.plans.rows.map((r) => (
              <tr key={r.key}><th scope="row">{r.label}</th>{sold.map((p) => <td key={p.key} className={p.features.includes(r.key) ? "y" : "n"}><span>{p.features.includes(r.key) ? w.plans.yes : w.plans.no}</span></td>)}</tr>
            ))}
            <tr className="ask"><td />{sold.map((p) => <td key={p.key}><a href={`#request-${p.key}`}>{w.plans.choose.replace("{name}", p.name)}</a></td>)}</tr>
          </tbody>
        </table>
      </div>
      {priced && <p className="st-small">{w.plans.vat}</p>}
    </>
  );
}
