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
      <section className="rounded-[14px] border border-line bg-surface p-4 text-sm">
        <h2 className="font-semibold">{t("api_ref")}</h2>
        <p className="mt-1 text-muted">{t("api_refHelp")}</p>
        <table className="mt-3 w-full text-xs" dir="ltr">
          <tbody>
            {[
              ["GET", "/me", "—"],
              ["GET", "/contacts?phone=&q=&limit=&offset=", "contacts:read"],
              ["GET", "/contacts/{id}", "contacts:read"],
              ["POST", "/contacts  {phone, name?, email?, source?, custom?, tags?}", "contacts:write"],
              ["GET", "/cards?type=&status=&contact_id=", "cards:read"],
              ["GET", "/cards/{ref}", "cards:read"],
              ["POST", "/cards  {type, contact_id | phone, title?, stage?, data?}", "cards:write"],
              ["PATCH", "/cards/{ref}  {stage?, status?, reason?, data?}", "cards:write"],
              ["POST", "/messages  {contact_id | phone, text}", "messages:send"],
            ].map(([m, p, sc]) => (
              <tr key={p} className="border-t border-line-soft">
                <td className="py-1.5 pe-3 font-bold">{m}</td>
                <td className="font-mono">{p}</td>
                <td className="text-end text-muted">{sc}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <pre dir="ltr" className="mt-3 overflow-x-auto rounded-[10px] bg-gray-900 p-3 text-xs leading-5 text-gray-100">{ex(`curl -X POST BASE/contacts \\
  -H "Authorization: Bearer dtk_…" -H "Content-Type: application/json" \\
  -d '{"phone":"+971501234567","name":"Ahmed","tags":["website"]}'`)}</pre>
        <p className="mt-2 text-xs text-muted">{t("api_note")}</p>
      </section>
    </div>
  );
}
