import { getTranslations } from "next-intl/server";
import { ForgotForm } from "./forgot-form";

export default async function ForgotPage() {
  const t = await getTranslations("password");
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-5 rounded-2xl border border-line bg-surface p-7 shadow-sm">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand font-bold text-brand-ink">DT</div>
        <div className="space-y-1">
          <h1 className="text-xl font-bold">{t("forgotTitle")}</h1>
          <p className="text-sm text-muted">{t("forgotHelp")}</p>
        </div>
        <ForgotForm />
      </div>
    </main>
  );
}
