import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { headers } from "next/headers";
import { code, EndpointCards, EndpointLinks, ScopeList } from "@/components/api-docs";
import { PLATFORM_ENDPOINTS, PLATFORM_EVENTS, PLATFORM_SCOPE_GROUPS } from "@/lib/platform-api/reference";
import { platformAdminOnly } from "../../staff/shared";

export const dynamic = "force-dynamic";

/** Reference of the platform API, written from lib/platform-api/reference.ts. */
export default async function PlatformApiDocs() {
  await platformAdminOnly();
  const t = await getTranslations("platform.api");
  const td = await getTranslations("developers");
  const en = (await getLocale()) === "en";
  const h = await headers();
  const base = `${(process.env.BETTER_AUTH_URL ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`).replace(/\/$/, "")}/api/platform/v1`;
  const sec = "scroll-mt-6 border-t border-line pt-8";
  const lead = "mt-2 max-w-2xl text-sm leading-7 text-muted";
  return (
    <div className="flex gap-8 px-4 py-6 md:px-8">
      <nav aria-label={td("contents")} className="sticky top-6 hidden h-[calc(100vh-3rem)] w-52 shrink-0 overflow-y-auto text-sm xl:block">
        <ul className="space-y-2">
          {PLATFORM_ENDPOINTS.map((g) => (
            <li key={g.key}>
              <a href={`#g-${g.key}`} className="font-medium hover:text-brand">{en ? g.en : g.ar}</a>
              <EndpointLinks endpoints={g.endpoints} />
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0 max-w-4xl flex-1 space-y-8">
        <section>
          <Link href="/platform/api" className="text-sm text-muted hover:text-brand">{en ? "←" : "→"} {t("title")}</Link>
          <h1 className="mt-1 text-[22px] font-bold">{t("docsTitle")}</h1>
          <p className={lead}>{t("docsLead")}</p>
          <pre dir="ltr" className={`${code} mt-3`}>{`curl ${base}/me \\
  -H "Authorization: Bearer dtp_xxxxxxxxxxxxxxxx"

{ "data": { … } }
{ "error": { "code": "missing_scope", "message": "…" } }`}</pre>
          <p className={lead}>{t("docsRules")}</p>
          <p className={lead}>{t("docsNever")}</p>
        </section>
        <section className={sec}>
          <h2 className="text-lg font-semibold">{td("scopesTitle")}</h2>
          <ScopeList groups={PLATFORM_SCOPE_GROUPS} />
        </section>
        {PLATFORM_ENDPOINTS.map((g) => (
          <section key={g.key} id={`g-${g.key}`} className={sec}>
            <h2 className="text-lg font-semibold">{en ? g.en : g.ar}</h2>
            <EndpointCards endpoints={g.endpoints} base={base} keyHint="dtp_…" />
          </section>
        ))}
        <section className={sec}>
          <h2 className="text-lg font-semibold">{t("events")}</h2>
          <ul className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">
            {PLATFORM_EVENTS.map((e) => (
              <li key={e.key} className="flex flex-col">
                <code dir="ltr" className="text-start text-[12.5px] font-semibold text-brand">{e.key}</code>
                <span className="text-muted">{en ? e.en : e.ar}</span>
              </li>
            ))}
          </ul>
          <pre dir="ltr" className={`${code} mt-4`}>{`X-DTCRM-Event: company.plan_changed
X-DTCRM-Signature: t=1798300000,v1=4f1c…

{ "id": "5b7c…", "event": "company.plan_changed", "created_at": "2027-01-05T09:00:00Z",
  "data": { "company": { "id": "…", "name": "Al Noor", "status": "active", "plan": "pro" },
            "change": { "plan": "pro" }, "happened_at": "2027-01-05T09:00:00Z" } }`}</pre>
          <p className={lead}>{td("verify")}</p>
          <p className={lead}>{td("retries")}</p>
        </section>
      </div>
    </div>
  );
}
