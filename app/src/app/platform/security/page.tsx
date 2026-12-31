import { getTranslations } from "next-intl/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { requirePlatform } from "@/lib/guard";
import { TwoFactorPanel } from "./two-factor-panel";

/** Two-step sign-in for the signed-in platform account. */
export default async function Security() {
  const u = await requirePlatform();
  const t = await getTranslations("platform.security");
  const [row] = await getDb().select({ on: s.user.twoFactorEnabled }).from(s.user).where(eq(s.user.id, u.loginId));
  return (
    <div className="flex max-w-2xl flex-col gap-4 px-4 py-6 md:px-8">
      <div>
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="text-sm text-muted">{t("help")}</p>
      </div>
      <TwoFactorPanel on={!!row?.on} />
    </div>
  );
}
