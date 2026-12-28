import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { langPrefix, publicMeta } from "@/lib/seo";
import { getPlatformConfig } from "@/lib/platform/config";
import { BrandMark, PlatformFooter } from "@/components/brand/brand";
import { code, EndpointCards, EndpointLinks, ScopeList } from "@/components/api-docs";
import { ENDPOINTS, SCOPE_GROUPS } from "@/lib/integrations/reference";
import { WEBHOOK_EVENTS } from "@/lib/integrations/catalog";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("developers");
  return publicMeta("/developers", { title: t("title"), description: t("lead") });
}

/** Public API reference: no sign-in needed. Generated from lib/integrations/reference.ts. */
export default async function Developers() {
  const cfg = await getPlatformConfig();
  const t = await getTranslations("developers");
  const tn = await getTranslations("nav");
  const te = await getTranslations("integrations");
  const locale = await getLocale();
  const L = (x: { ar: string; en: string }) => (locale === "en" ? x.en : x.ar);
  const h = await headers();
  const origin = (process.env.BETTER_AUTH_URL ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`).replace(/\/$/, "");
  const base = `${origin}/api/v1`;
  const sec = "scroll-mt-20 border-t border-gray-200 pt-8";
  return (
    <div className="min-h-screen bg-white text-gray-900">
      <header className="sticky top-0 z-20 border-b border-gray-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-3">
          <Link href="/login" className="flex items-center gap-2.5">
            <BrandMark cfg={cfg} size={32} />
            <span className="font-semibold">{cfg.general.name}</span>
          </Link>
          <span className="text-gray-300">/</span>
          <span className="text-sm text-gray-600">{t("title")}</span>
          <span className="flex-1" />
          <Link href={`${await langPrefix()}/help/api`} className="text-sm text-gray-600 hover:text-gray-900">{tn("help")}</Link>
          <code dir="ltr" className="hidden rounded bg-gray-100 px-2 py-1 text-xs text-gray-700 sm:block">API v1</code>
        </div>
      </header>

      <div className="mx-auto flex max-w-6xl gap-10 px-6 py-10">
        <nav aria-label={t("contents")} className="sticky top-20 hidden h-[calc(100vh-6rem)] w-56 shrink-0 overflow-y-auto text-sm lg:block">
          <ul className="space-y-1.5">
            {(["start", "auth", "errors", "scopes"] as const).map((k) => (
              <li key={k}><a href={`#${k}`} className="text-gray-600 hover:text-gray-900">{t(`nav_${k}`)}</a></li>
            ))}
            {ENDPOINTS.map((g) => (
              <li key={g.key}>
                <a href={`#g-${g.key}`} className="font-medium text-gray-800 hover:text-teal-700">{L(g)}</a>
                <EndpointLinks endpoints={g.endpoints} />
              </li>
            ))}
            <li><a href="#webhooks" className="font-medium text-gray-800 hover:text-teal-700">{t("nav_webhooks")}</a></li>
          </ul>
        </nav>

        <main className="min-w-0 flex-1 space-y-8">
          <section id="start" className="scroll-mt-20">
            <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
            <p className="mt-3 max-w-2xl leading-7 text-gray-700">{t("lead")}</p>
            <dl className="mt-5 grid max-w-2xl gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-[10px] border border-gray-200 p-3">
                <dt className="text-xs text-gray-500">{t("baseUrl")}</dt>
                <dd><code dir="ltr" className="break-all font-semibold">{base}</code></dd>
              </div>
              <div className="rounded-[10px] border border-gray-200 p-3">
                <dt className="text-xs text-gray-500">{t("format")}</dt>
                <dd>{t("formatValue")}</dd>
              </div>
            </dl>
          </section>

          <section id="auth" className={sec}>
            <h2 className="text-xl font-bold">{t("authTitle")}</h2>
            <p className="mt-2 max-w-2xl leading-7 text-gray-700">{t("authBody")}</p>
            <pre dir="ltr" className={`${code} mt-3`}>{`curl ${base}/me \\
  -H "Authorization: Bearer dtk_xxxxxxxxxxxxxxxx"`}</pre>
            <ul className="mt-3 max-w-2xl list-disc space-y-1 ps-5 text-sm text-gray-700">
              <li>{t("authNote1")}</li>
              <li>{t("authNote2")}</li>
              <li>{t("authNote3")}</li>
            </ul>
          </section>

          <section id="errors" className={sec}>
            <h2 className="text-xl font-bold">{t("errorsTitle")}</h2>
            <p className="mt-2 max-w-2xl leading-7 text-gray-700">{t("errorsBody")}</p>
            <pre dir="ltr" className={`${code} mt-3`}>{`// 2xx
{ "data": { … } }

// 4xx
{ "error": { "code": "forbidden", "message": "this key lacks the cards:write permission" } }`}</pre>
            <table className="mt-3 w-full max-w-2xl text-sm">
              <tbody>
                {(["400", "401", "403", "404", "422", "429"] as const).map((c) => (
                  <tr key={c} className="border-t border-gray-100">
                    <td className="w-16 py-1.5 font-mono font-semibold" dir="ltr">{c}</td>
                    <td className="py-1.5 text-gray-700">{t(`err_${c}`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 max-w-2xl text-sm text-gray-700">{t("paging")}</p>
          </section>

          <section id="scopes" className={sec}>
            <h2 className="text-xl font-bold">{t("scopesTitle")}</h2>
            <p className="mt-2 max-w-2xl leading-7 text-gray-700">{t("scopesBody")}</p>
            <ScopeList groups={SCOPE_GROUPS} />
          </section>

          {ENDPOINTS.map((g) => (
            <section key={g.key} id={`g-${g.key}`} className={sec}>
              <h2 className="text-xl font-bold">{L(g)}</h2>
              {g.intro && <p className="mt-2 max-w-2xl leading-7 text-gray-700">{L(g.intro)}</p>}
              <EndpointCards endpoints={g.endpoints} base={base} keyHint="dtk_…" />
            </section>
          ))}

          <section id="webhooks" className={sec}>
            <h2 className="text-xl font-bold">{t("webhooksTitle")}</h2>
            <p className="mt-2 max-w-2xl leading-7 text-gray-700">{t("webhooksBody")}</p>
            <ul className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">
              {WEBHOOK_EVENTS.map((ev) => (
                <li key={ev} className="flex items-center gap-2">
                  <code dir="ltr" className="text-[12.5px] font-semibold text-teal-800">{ev}</code>
                  <span className="text-gray-600">{te(`ev_${ev.replace(".", "_")}` as "ev_contact_created")}</span>
                </li>
              ))}
            </ul>
            <pre dir="ltr" className={`${code} mt-4`}>{`POST https://your-system.example/hooks
X-DTCRM-Event: item.stage_changed
X-DTCRM-Delivery: 5b7c…
X-DTCRM-Signature: t=1798300000,v1=4f1c…

{ "id": "5b7c…", "event": "item.stage_changed", "created_at": "2027-01-05T09:00:00Z",
  "data": { "workItemId": "…", "contactId": "…", "from": "new", "to": "contacted" } }`}</pre>
            <p className="mt-3 max-w-2xl text-sm text-gray-700">{t("verify")}</p>
            <pre dir="ltr" className={`${code} mt-3`}>{`import { createHmac, timingSafeEqual } from "node:crypto";

function verify(rawBody, header, secret) {
  const { t, v1 } = Object.fromEntries(header.split(",").map((p) => p.split("=")));
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false; // older than 5 minutes
  const expected = createHmac("sha256", secret).update(\`\${t}.\${rawBody}\`).digest("hex");
  return timingSafeEqual(Buffer.from(expected), Buffer.from(v1));
}`}</pre>
            <p className="mt-3 max-w-2xl text-sm text-gray-700">{t("retries")}</p>
          </section>
        </main>
      </div>
      <PlatformFooter />
    </div>
  );
}
