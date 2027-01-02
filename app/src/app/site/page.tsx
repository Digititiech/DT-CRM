import "@fontsource/lalezar/400.css";
import "./site.css";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { BrandMark } from "@/components/brand/brand";
import { JsonLd } from "@/components/json-ld";
import { articleBy } from "@/lib/help";
import { writeDay } from "@/lib/dates";
import { getPlatformConfig } from "@/lib/platform/config";
import { getPlans, offerRunning, type Plan } from "@/lib/platform/plans";
import { appUrl, hostOrigin, publicMeta, salesGraph } from "@/lib/seo";
import { inLang } from "@/lib/seo-paths";
import { marketingUrl } from "@/lib/seo-urls";
import { READ_NEXT, SITE } from "./content";
import { RequestForm } from "./request-form";
import { WhoSees } from "./who-sees";

export const dynamic = "force-dynamic";
const SOLD = ["basic", "pro", "full"] as const;

const langNow = async () => ((await getLocale()) === "en" ? "en" : ("ar" as const));

export async function generateMetadata(): Promise<Metadata> {
  const w = SITE[await langNow()].meta;
  const cfg = await getPlatformConfig();
  const lang = await langNow();
  const own = lang === "en" ? { title: cfg.seo.titleEn, description: cfg.seo.descEn } : { title: cfg.seo.titleAr, description: cfg.seo.descAr };
  return publicMeta("/", { title: own.title || w.title, description: own.description || w.description, site: true });
}

/** The sales page (dtcrm.cloud). One conversation, followed from an unanswered message to a paid invoice. */
export default async function Site() {
  const lang = await langNow();
  // One address only: opened on the program's, it sends people to its own.
  if (marketingUrl() && (await hostOrigin()).which === "app") redirect(`${marketingUrl()}${lang === "en" ? "/en" : "/"}`);
  const w = SITE[lang];
  const [cfg, plans] = await Promise.all([getPlatformConfig(), getPlans()]);
  const sold = SOLD.map((k) => ({ key: k, ...plans[k], name: lang === "en" ? plans[k].nameEn : plans[k].nameAr }));
  const app = appUrl();
  const to = (p: string) => `${app}${inLang(p, lang)}`;
  const phone = cfg.general.supportPhone.replace(/\D/g, "");
  const whatsapp = phone ? `https://wa.me/${phone}` : null;
  const hasPrivacy = !!(cfg.legal.privacyAr || cfg.legal.privacyEn), hasTerms = !!(cfg.legal.termsAr || cfg.legal.termsEn);
  const owner = (lang === "en" ? cfg.operator.legalNameEn : cfg.operator.legalNameAr) || cfg.operator.legalNameAr || cfg.general.name;
  const money = (n: number, cur: string) => new Intl.NumberFormat(lang === "en" ? "en-AE" : "ar-AE-u-nu-latn", { style: "currency", currency: cur, minimumFractionDigits: 0 }).format(n);
  const f = w.faq.items.map((x) => ({ q: x.q, a: x.a }));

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
  const priced = sold.some((p) => p.pricing.monthly !== null || p.pricing.yearly !== null);
  const extras = sold.some((p) => p.pricing.extraNumber !== null && p.pricing.extraUser !== null);

  return (
    <div className="st" lang={lang} dir={lang === "en" ? "ltr" : "rtl"}>
      <JsonLd data={salesGraph(cfg, lang, { ...w.meta, faq: f, offers: sold.map((p) => ({ name: p.name, monthly: (offerRunning(p.pricing) ? p.pricing.offer.monthly : null) ?? p.pricing.monthly, currency: p.pricing.currency })) })} />
      <header className="st-top">
        <a href={inLang("/", lang)} aria-label={cfg.general.name} className="st-logo"><BrandMark cfg={cfg} size={38} /></a>
        <nav>
          <a href="#plans">{w.nav.plans}</a>
          <a href="#questions">{w.nav.questions}</a>
          <a href={to("/help")}>{w.nav.help}</a>
          <a href={lang === "en" ? "/" : "/en"} hrefLang={lang === "en" ? "ar" : "en"} lang={lang === "en" ? "ar" : "en"}>{w.nav.lang}</a>
          <a href={to("/login")}>{w.nav.signIn}</a>
        </nav>
      </header>

      <main>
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
          <p>{w.plans.p}{!priced && ` ${w.plans.noPrice}`}</p>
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
          <ul className="st-cards">
            {sold.map((p) => (
              <li key={p.key}>
                <h3>{p.name}</h3>
                {priced && <p>{price(p)}</p>}
                <dl>
                  <div><dt>{w.plans.numbers}</dt><dd>{p.limits.numbers ?? w.plans.noLimit}</dd></div>
                  <div><dt>{w.plans.users}</dt><dd>{p.limits.users ?? w.plans.noLimit}</dd></div>
                  {extras && p.pricing.extraNumber !== null && p.pricing.extraUser !== null && <div><dt>{w.plans.more}</dt><dd>{w.plans.extra.replace("{n}", money(p.pricing.extraNumber, p.pricing.currency)).replace("{u}", money(p.pricing.extraUser, p.pricing.currency))}</dd></div>}
                  {w.plans.rows.map((r) => <div key={r.key} className={p.features.includes(r.key) ? "y" : "n"}><dt>{r.label}</dt><dd>{p.features.includes(r.key) ? w.plans.yes : w.plans.no}</dd></div>)}
                </dl>
                <a href={`#request-${p.key}`}>{w.plans.choose.replace("{name}", p.name)}</a>
              </li>
            ))}
          </ul>
          {priced && <p className="st-small">{w.plans.vat}</p>}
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

        <section id="request" className="st-ask">
          <div>
            <h2>{w.form.h}</h2>
            <p>{w.form.p}</p>
          </div>
          <RequestForm t={w.form} plans={sold.map((p) => ({ key: p.key, name: p.name }))} lang={lang} whatsapp={whatsapp} privacy={hasPrivacy ? to("/legal/privacy") : null} />
        </section>
      </main>

      <footer className="st-foot">
        <div>
          <b>{w.foot.help}</b>
          <ul>{READ_NEXT.map((slug) => articleBy(slug, false)).filter((a) => !!a).map((a) => <li key={a.slug}><a href={to(`/help/${a.slug}`)}>{a[lang].title}</a></li>)}</ul>
        </div>
        <div>
          <b>{owner}</b>
          <ul>
            {cfg.general.supportEmail && <li><a href={`mailto:${cfg.general.supportEmail}`} dir="ltr">{cfg.general.supportEmail}</a></li>}
            {whatsapp && <li><a href={whatsapp} dir="ltr">{cfg.general.supportPhone}</a></li>}
            {hasPrivacy && <li><a href={to("/legal/privacy")}>{lang === "en" ? "Privacy policy" : "سياسة الخصوصية"}</a></li>}
            {hasTerms && <li><a href={to("/legal/terms")}>{lang === "en" ? "Terms" : "الشروط والأحكام"}</a></li>}
          </ul>
        </div>
      </footer>
    </div>
  );
}
