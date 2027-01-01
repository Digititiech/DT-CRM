import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { publicMeta, sitePageGraph } from "@/lib/seo";
import { PAGES } from "../pages";
import { isPriced, PlansTable } from "../plans-table";
import { langNow, siteData, SiteFrame } from "../shell";

export const dynamic = "force-dynamic";
export const generateMetadata = async (): Promise<Metadata> => publicMeta("/pricing", { ...PAGES[await langNow()]["/pricing"].meta, site: true });

/** The packages on a page of their own, with what is the same in all of them and the questions asked before subscribing. */
export default async function Pricing() {
  const data = await siteData("/pricing");
  const { lang, cfg, w, sold } = data;
  const t = PAGES[lang]["/pricing"];
  return (
    <SiteFrame data={data}>
      <JsonLd data={sitePageGraph(cfg, lang, { path: "/pricing", ...t.meta, name: t.nav, faq: t.faq.items })} />
      <section className="st-open">
        <h1>{t.h1}</h1>
        <p>{t.p}{!isPriced(sold) && ` ${w.plans.noPrice}`}</p>
        <a href="#request" className="st-btn">{t.ask}</a>
      </section>
      <section className="st-plans first">
        <PlansTable data={data} />
      </section>
      <section className="st-same">
        <h2>{t.same.h}</h2>
        <ul>{t.same.points.map((p) => <li key={p}>{p}</li>)}</ul>
      </section>
      <section className="st-faq">
        <h2>{t.faq.h}</h2>
        <dl>{t.faq.items.map((x) => <div key={x.q}><dt>{x.q}</dt><dd>{x.a}</dd></div>)}</dl>
      </section>
    </SiteFrame>
  );
}
