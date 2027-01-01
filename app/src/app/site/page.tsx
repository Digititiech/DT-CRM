import type { Metadata } from "next";
import { JsonLd } from "@/components/json-ld";
import { getPlatformConfig } from "@/lib/platform/config";
import { offerRunning } from "@/lib/platform/plans";
import { publicMeta, salesGraph } from "@/lib/seo";
import { sitePath } from "@/lib/seo-paths";
import { SITE } from "./content";
import { PAGES } from "./pages";
import { isPriced, PlansTable } from "./plans-table";
import { langNow, siteData, SiteFrame } from "./shell";
import { WhoSees } from "./who-sees";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const w = SITE[await langNow()].meta;
  const cfg = await getPlatformConfig();
  const lang = await langNow();
  const own = lang === "en" ? { title: cfg.seo.titleEn, description: cfg.seo.descEn } : { title: cfg.seo.titleAr, description: cfg.seo.descAr };
  return publicMeta("/", { title: own.title || w.title, description: own.description || w.description, site: true });
}

/** The sales page (dtcrm.cloud). One conversation, followed from an unanswered message to a paid invoice. */
export default async function Site() {
  const data = await siteData("/");
  const { lang, cfg, w, sold, to } = data;
  return (
    <SiteFrame data={data}>
      <JsonLd data={salesGraph(cfg, lang, { ...w.meta, faq: w.faq.items.map((x) => ({ q: x.q, a: x.a })), offers: sold.map((p) => ({ name: p.name, monthly: (offerRunning(p.pricing) ? p.pricing.offer.monthly : null) ?? p.pricing.monthly, currency: p.pricing.currency })) })} />
      <section className="st-hero">
        <blockquote className="st-msg in huge">
          <p>{w.hero.missed}</p>
          <time>{w.hero.time}</time>
        </blockquote>
        <p className="st-seen">{w.hero.seen}</p>
        <div className="st-msg out pitch">
          <span className="st-dots" aria-hidden="true"><i /><i /><i /></span>
          <div>
            <h1>{w.hero.h1}</h1>
            <p>{w.hero.p}</p>
            <p className="st-acts">
              <a href="#request" className="st-btn">{w.hero.ask}</a>
              <a href="#story">{w.hero.follow}</a>
            </p>
          </div>
        </div>
      </section>

      <section id="story" className="st-story">
        {w.story.map((x, i) =>
          "day" in x ? (
            <p key={i} className="st-day">{x.day}</p>
          ) : "from" in x ? (
            <blockquote key={i} className={`st-msg ${x.from === "customer" ? "in" : "out"}`}>
              <cite>{x.who}</cite>
              <p>{x.text}</p>
              <time>{x.auto && <span>{x.auto} </span>}{x.time}</time>
            </blockquote>
          ) : (
            <article key={i} className={`st-note ${x.shot ? (x.shot.tall ? "tall" : "shot") : ""}`}>
              <div>
                <h2>{x.h}</h2>
                <p>{x.p}</p>
              </div>
              {x.shot && (
                // A real phone screen on phones, so it can be read; the wide screen elsewhere.
                <picture>
                  <source media="(max-width: 40rem)" srcSet={`/site/${x.shot.name}-m-${lang}.webp`} width={x.shot.m[0]} height={x.shot.m[1]} />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/site/${x.shot.name}-${lang}.webp`} width={x.shot.w} height={x.shot.h} alt={x.shot.alt} loading="lazy" decoding="async" />
                </picture>
              )}
            </article>
          ),
        )}
      </section>

      <section className="st-rule">
        <div>
          <h2>{w.sees.h}</h2>
          <p>{w.sees.p}</p>
        </div>
        <WhoSees people={w.sees.people} roles={w.sees.roles} rows={w.sees.rows} pick={w.sees.pick} count={w.sees.count} owner={w.sees.owner} />
      </section>

      <section id="plans" className="st-plans">
        <h2>{w.plans.h}</h2>
        <p>{w.plans.p}{!isPriced(sold) && ` ${w.plans.noPrice}`}</p>
        <PlansTable data={data} />
        <p className="st-more"><a href={sitePath("/pricing", lang)}>{PAGES[lang]["/pricing"].more}</a></p>
      </section>

      <section id="questions" className="st-faq">
        <h2>{w.faq.h}</h2>
        <dl>
          {w.faq.items.map((x) => (
            <div key={x.q}>
              <dt>{x.q}</dt>
              <dd>{x.a} {x.link && <a href={to(x.link.href)}>{x.link.text}</a>}</dd>
            </div>
          ))}
        </dl>
      </section>
    </SiteFrame>
  );
}
