import { getTranslations } from "next-intl/server";
import { checkLink } from "@/lib/mail/password-links";
import { PasswordForm } from "./password-form";

export const dynamic = "force-dynamic";

/** Public page behind an invite or reset email: choose a password. */
export default async function PasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await getTranslations("password");
  const link = await checkLink(token);
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-5 rounded-2xl border border-line bg-surface p-7 shadow-sm">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand font-bold text-brand-ink">DT</div>
        {link ? (
          <>
            <div className="space-y-1">
              <h1 className="text-xl font-bold">{link.purpose === "invite" ? t("inviteTitle", { name: link.name }) : t("resetTitle")}</h1>
              <p className="text-sm text-muted">{t("for")} <bdi dir="ltr">{link.email}</bdi></p>
            </div>
            <PasswordForm token={token} />
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold">{t("expiredTitle")}</h1>
            <p className="text-sm text-muted">{t("expired")}</p>
            <a href="/forgot" className="block text-sm text-brand underline">{t("askNew")}</a>
          </>
        )}
      </div>
    </main>
  );
}
