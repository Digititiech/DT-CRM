import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { actorOf, requireUser } from "@/lib/auth";
import { WEBHOOK_EVENTS } from "@/lib/integrations/catalog";
import { listWebhooks } from "@/lib/integrations/service";
import { WebhooksManager } from "@/components/webhooks-manager";
import { createWebhookAction, deleteWebhookAction, rotateWebhookAction, testWebhookAction, updateWebhookAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function WebhooksPage() {
  const u = await requireUser();
  const t = await getTranslations("integrations");
  const hooks = await listWebhooks(actorOf(u));
  return (
    <div className="flex max-w-5xl flex-col gap-5">
      <div>
        <Link href="/settings/integrations" className="text-sm text-muted hover:text-brand">← {t("title")}</Link>
        <h1 className="mt-1 text-[22px] font-bold">{t("wh_title")}</h1>
        <p className="max-w-2xl text-sm text-muted">{t("wh_help")}</p>
      </div>
      <WebhooksManager
        events={WEBHOOK_EVENTS.map((e) => ({ key: e, name: t(`ev_${e.replace(".", "_")}` as "ev_contact_created") }))}
        defaults={["contact.created", "item.created"]}
        actions={{ create: createWebhookAction, update: updateWebhookAction, rotate: rotateWebhookAction, remove: deleteWebhookAction, test: testWebhookAction }}
        hooks={hooks.map((h) => ({ ...h, lastAt: h.lastAt?.toISOString() ?? null, createdAt: h.createdAt.toISOString(), deliveries: h.deliveries.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() })) }))}
        demo={u.companyIsDemo}
      />
      <details className="rounded-[14px] border border-line bg-surface p-4 text-sm">
        <summary className="cursor-pointer font-semibold">{t("wh_verify")}</summary>
        <p className="mt-2 text-muted">{t("wh_verifyHelp")}</p>
        <pre dir="ltr" className="mt-2 overflow-x-auto rounded-[10px] bg-gray-900 p-3 text-xs leading-5 text-gray-100">{`// Node.js
const [t, v1] = header("X-DTCRM-Signature").split(",").map(p => p.split("=")[1]);
const expected = crypto.createHmac("sha256", SECRET).update(t + "." + rawBody).digest("hex");
if (expected !== v1 || Date.now() / 1000 - Number(t) > 300) reject();`}</pre>
      </details>
    </div>
  );
}
