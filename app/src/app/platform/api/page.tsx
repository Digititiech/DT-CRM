import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { WebhooksManager } from "@/components/webhooks-manager";
import { PLATFORM_EVENTS } from "@/lib/platform-api/reference";
import { listPlatformKeys, listPlatformWebhooks, platformApiLog } from "@/lib/platform-api/service";
import { platformAdminOnly } from "../staff/shared";
import { createHookAction, deleteHookAction, rotateHookAction, testHookAction, updateHookAction } from "./actions";
import { KeysManager } from "./keys-manager";

export const dynamic = "force-dynamic";

/** Keys, outgoing events and the call log of the platform API. The platform admin only. */
export default async function PlatformApiPage() {
  const by = await platformAdminOnly();
  const t = await getTranslations("platform.api");
  const fmt = await getFormatter();
  const en = (await getLocale()) === "en";
  const [keys, hooks, log] = await Promise.all([listPlatformKeys(by), listPlatformWebhooks(by), platformApiLog(by)]);
  const when = (d: Date) => fmt.dateTime(d, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dubai" });
  const btn = "inline-flex h-10 items-center rounded-[10px] border border-line px-4 text-sm font-semibold hover:border-brand hover:text-brand";
  return (
    <div className="flex max-w-5xl flex-col gap-8 px-4 py-6 md:px-8">
      <div>
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="max-w-2xl text-sm text-muted">{t("help")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/platform/api/docs" className={btn}>{t("docs")}</Link>
          <a href="/platform/api/openapi.json" className={btn}>{t("openapi")}</a>
        </div>
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("keys")}</h2>
        <KeysManager keys={keys.map((k) => ({ id: k.id, name: k.name, prefix: k.prefix, scopes: k.scopes, ips: k.allowedIps, expires: k.expiresAt && when(k.expiresAt), expired: !!k.expiresAt && k.expiresAt <= new Date(), used: k.lastUsedAt && when(k.lastUsedAt), revoked: !!k.revokedAt }))} />
      </section>
      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t("events")}</h2>
          <p className="max-w-2xl text-sm text-muted">{t("eventsHelp")}</p>
        </div>
        <WebhooksManager
          demo={false}
          events={PLATFORM_EVENTS.map((e) => ({ key: e.key, name: en ? e.en : e.ar }))}
          defaults={["company.created", "company.suspended"]}
          hooks={hooks.map((h) => ({ ...h, lastAt: h.lastAt?.toISOString() ?? null, createdAt: h.createdAt.toISOString(), deliveries: h.deliveries.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() })) }))}
          actions={{ create: createHookAction, update: updateHookAction, rotate: rotateHookAction, remove: deleteHookAction, test: testHookAction }}
        />
      </section>
      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t("log")}</h2>
          <p className="max-w-2xl text-sm text-muted">{t("logHelp")}</p>
        </div>
        {log.length === 0 ? (
          <p className="rounded-[14px] border border-dashed border-line p-6 text-center text-sm text-muted">{t("logEmpty")}</p>
        ) : (
          <ul className="divide-y divide-line-soft overflow-hidden rounded-[14px] border border-line bg-surface text-sm">
            {log.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                <span dir="ltr" className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.status < 400 ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>{r.status}</span>
                <code dir="ltr" className="min-w-0 break-all text-xs">{r.method} {r.path}</code>
                {r.error && <code dir="ltr" className="text-xs text-danger">{r.error}</code>}
                <span className="ms-auto text-xs text-muted">{r.key} · {when(r.at)}{r.ip && <> · <span dir="ltr">{r.ip}</span></>}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
