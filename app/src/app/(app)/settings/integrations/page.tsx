import { abilities, requireSettings } from "@/lib/guard";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { CATEGORIES, INTEGRATIONS } from "@/lib/integrations/catalog";
import { listApiKeys, listWebhooks, myIntegrationRequests } from "@/lib/integrations/service";
import { IntegrationsGrid } from "./grid";

export const dynamic = "force-dynamic";

/** Settings → Integrations: every connection the company can make, live or coming. */
export default async function IntegrationsPage() {
  const u = await requireSettings("api");
  const a = actorOf(u);
  const t = await getTranslations("integrations");
  const locale = await getLocale();
  const [requested, keys, hooks] = await Promise.all([myIntegrationRequests(a), listApiKeys(a), listWebhooks(a)]);
  const connected: Record<string, string> = {
    api: keys.filter((k) => !k.revokedAt).length ? t("nKeys", { n: keys.filter((k) => !k.revokedAt).length }) : "",
    webhooks: hooks.filter((h) => h.active).length ? t("nHooks", { n: hooks.filter((h) => h.active).length }) : "",
  };
  connected.zapier = connected.webhooks || connected.api;
  return (
    <div className="flex max-w-6xl flex-col gap-5">
      <div>
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="max-w-2xl text-sm text-muted">{t("help")}</p>
      </div>
      <IntegrationsGrid
        lang={locale === "en" ? "en" : "ar"}
        categories={CATEGORIES}
        items={INTEGRATIONS.filter((i) => i.key !== "meta" || abilities(u).can("meta"))}
        requested={requested}
        connected={connected}
        demo={u.companyIsDemo}
      />
    </div>
  );
}
