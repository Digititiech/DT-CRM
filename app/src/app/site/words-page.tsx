import { JsonLd } from "@/components/json-ld";
import { sitePageGraph } from "@/lib/seo";
import { PAGES } from "./pages";
import { siteData, SiteFrame } from "./shell";

/** Features and connections: an opening, then one section for each tool, with its screen when there is one. */
export async function WordsPage({ path }: { path: "/features" | "/integrations" }) {
  const data = await siteData(path);
  const { lang, cfg, to } = data;
  const t = PAGES[lang][path];
  return (
    <SiteFrame data={data}>
      <JsonLd data={sitePageGraph(cfg, lang, { path, ...t.meta, name: t.nav })} />
      <section className="st-open">
        <h1>{t.h1}</h1>
        <p>{t.p}</p>
        <a href="#request" className="st-btn">{t.ask}</a>
      </section>
      <div className="st-list">
        {t.sections.map((x) => (
          <section key={x.h} className={x.shot ? "pic" : undefined}>
            <div>
              <h2>{x.h}</h2>
              <p>{x.p}</p>
              {x.shot && <Points x={x} to={to} />}
            </div>
            {x.shot ? (
              <picture>
                <source media="(max-width: 40rem)" srcSet={`/site/${x.shot.name}-m-${lang}.webp`} width={x.shot.m[0]} height={x.shot.m[1]} />
                <img src={`/site/${x.shot.name}-${lang}.webp`} width={x.shot.w} height={x.shot.h} alt={x.shot.alt} loading="lazy" decoding="async" />
              </picture>
            ) : (
              <div><Points x={x} to={to} /></div>
            )}
          </section>
        ))}
      </div>
    </SiteFrame>
  );
}

function Points({ x, to }: { x: (typeof PAGES)["ar"]["/features"]["sections"][number]; to: (p: string) => string }) {
  return (
    <>
      <ul>{x.points.map((p) => <li key={p}>{p}</li>)}</ul>
      {x.link && <p><a href={to(x.link.href)}>{x.link.text}</a></p>}
    </>
  );
}
