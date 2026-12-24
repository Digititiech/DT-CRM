import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { needsSetup } from "@/lib/setup";
import { SetupForm } from "./setup-form";

export const dynamic = "force-dynamic";

/** One-time page: create the first platform admin. Closed once one exists. */
export default async function SetupPage() {
  if (!(await needsSetup())) redirect("/login");
  const t = await getTranslations("setup");
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md space-y-5 rounded-2xl border border-line bg-surface p-7 shadow-sm">
        <div className="space-y-1">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand font-bold text-brand-ink">DT</div>
          <h1 className="pt-2 text-xl font-bold">{t("title")}</h1>
          <p className="text-sm text-muted">{t("intro")}</p>
        </div>
        <SetupForm />
      </div>
    </main>
  );
}
