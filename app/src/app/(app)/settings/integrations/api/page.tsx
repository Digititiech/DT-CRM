import Link from "next/link";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { actorOf, requireUser } from "@/lib/auth";
import { API_SCOPES } from "@/lib/integrations/catalog";
import { listApiKeys } from "@/lib/integrations/service";
import { ApiKeysManager } from "./manager";

export const dynamic = "force-dynamic";

export default async function ApiPage() {
  const u = await requireUser();
  const t = await getTranslations("integrations");
  const keys = await listApiKeys(actorOf(u));
  const h = await headers();
  const base = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}/api/v1`;
  const ex = (s: string) => s.replace(/BASE/g, base);
  return (
    <div className="flex max-w-5xl flex-col gap-5">
      <div>
        <Link href="/settings/integrations" className="text-sm text-muted hover:text-brand">← {t("title")}</Link>
        <h1 className="mt-1 text-[22px] font-bold">{t("api_title")}</h1>
        <p className="max-w-2xl text-sm text-muted">{t("api_help")}</p>
      </div>
      <ApiKeysManager scopes={[...API_SCOPES]} keys={keys.map((k) => ({ ...k, createdAt: k.createdAt.toISOString(), lastUsedAt: k.lastUsedAt?.toISOString() ?? null, revokedAt: k.revokedAt?.toISOString() ?? null }))} demo={u.companyIsDemo} />
      <section className="flex flex-wrap items-center gap-3 rounded-[14px] border border-line bg-surface p-4 text-sm">
        <div className="flex-1">
          <h2 className="font-semibold">{t("api_ref")}</h2>
          <p className="mt-1 text-muted">{t("api_refHelp")}</p>
        </div>
        <Link href="/developers" target="_blank" className="flex h-10 items-center rounded-[10px] border border-brand px-4 font-semibold text-brand hover:bg-brand-soft">{t("api_public")}</Link>
        <pre dir="ltr" className="w-full overflow-x-auto rounded-[10px] bg-gray-900 p-3 text-xs leading-5 text-gray-100">{ex(`curl -X POST BASE/contacts \\
  -H "Authorization: Bearer dtk_…" -H "Content-Type: application/json" \\
  -d '{"phone":"+971501234567","name":"Ahmed","tags":["website"]}'`)}</pre>
      </section>
    </div>
  );
}
