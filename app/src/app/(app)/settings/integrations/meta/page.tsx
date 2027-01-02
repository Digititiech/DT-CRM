import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireSettings } from "@/lib/guard";
import { metaAppStatus, moduleAccess } from "@/lib/meta/app";
import { listAttempts, listLinks, missingScopes, SOCIAL_MODULES } from "@/lib/meta/links";
import { getPlatformConfig } from "@/lib/platform/config";
import { MetaLinks } from "./manager";

export const dynamic = "force-dynamic";

/** Settings → Integrations → Meta: the official sign-in, the assets, and each one's modules. */
export default async function MetaPage({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const u = await requireSettings("meta");
  const t = await getTranslations("meta");
  const [{ r }, app, links, cfg, attempts] = await Promise.all([searchParams, metaAppStatus(), listLinks(actorOf(u)), getPlatformConfig(), listAttempts(actorOf(u))]);
  const access = Object.fromEntries(SOCIAL_MODULES.map((m) => { const a = moduleAccess(app, m, u.companyId); return [m, a === "ready" && !app?.configs[m] ? "not_set_up" : a]; }));
  const scopes = new Map(links.connections.map((c) => [c.id, c.scopes]));
  const taken = new Set(links.assets.map((a) => `${a.kind}:${a.externalId}`));
  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <div>
        <nav className="text-[13px] text-muted"><Link href="/settings">{t("back")}</Link> › Meta</nav>
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="max-w-2xl text-sm text-muted">{t("help")}</p>
      </div>
      <MetaLinks
        result={r}
        demo={u.companyIsDemo}
        access={access as Record<(typeof SOCIAL_MODULES)[number], "ready">}
        assets={links.assets.map((a) => ({
          id: a.id, kind: a.kind as "page", name: a.name, picture: a.picture, status: a.status as "connected", error: a.lastError,
          modules: SOCIAL_MODULES.map((m) => ({ key: m, on: !!a.modules[m], missing: missingScopes(a.kind as "page", m, scopes.get(a.connectionId) ?? []).length > 0 })),
        }))}
        offers={links.connections.filter((c) => c.status === "connected").flatMap((c) => c.available.filter((x) => !taken.has(`${x.kind}:${x.id}`)).map((x) => ({ connectionId: c.id, ...x, modules: SOCIAL_MODULES.filter((m) => !missingScopes(x.kind, m, c.scopes).length), missing: missingScopes(x.kind, "messages", c.scopes) })))}
        attempts={attempts}
        legal={{ privacy: !!(cfg.legal.privacyAr || cfg.legal.privacyEn), terms: !!(cfg.legal.termsAr || cfg.legal.termsEn) }}
      />
    </div>
  );
}
