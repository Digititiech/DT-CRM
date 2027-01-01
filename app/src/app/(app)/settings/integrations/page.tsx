import { abilities, requireSettings } from "@/lib/guard";
import { getLocale, getTranslations } from "next-intl/server";
import { and, inArray, ne } from "drizzle-orm";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { syncState } from "@/lib/inbox/sync";
import { QR_TYPES } from "@/lib/channels";
import { metaAppStatus, moduleAccess } from "@/lib/meta/app";
import { listLinks } from "@/lib/meta/links";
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
  const links = abilities(u).can("meta") ? (await listLinks(a)).assets : [];
  const numbers = await withActor(a, (tx) => tx.select({ status: s.whatsappNumber.status, lastSyncAt: s.whatsappNumber.lastSyncAt, lastStatusAt: s.whatsappNumber.lastStatusAt }).from(s.whatsappNumber).where(and(inArray(s.whatsappNumber.type, [...QR_TYPES]), ne(s.whatsappNumber.status, "archive"))));
  // Meta can be linked only once its official app is ready for this company.
  const metaReady = moduleAccess(await metaAppStatus(), "messages", u.companyId) === "ready";
  const live = numbers.filter((n) => syncState(n) === "ok").length;
  connected.meta = links.some((l) => l.status === "connected") ? t("nLinks", { n: links.filter((l) => l.status === "connected").length }) : "";
  connected.whatsapp_qr = live ? t("nNumbers", { n: live }) : "";
  // Set up inside the program but not linked yet, or linked and broken: said plainly, never as working.
  const unlinked: Record<string, string> = { ...(connected.meta ? {} : { meta: t(links.length ? "brokenLink" : "notLinked") }), ...(live ? {} : { whatsapp_qr: t(numbers.length ? "brokenLink" : "notLinked") }) };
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
        unlinked={unlinked}
        waiting={metaReady ? [] : ["meta"]}
        demo={u.companyIsDemo}
      />
    </div>
  );
}
