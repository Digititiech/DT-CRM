import { getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";

export default async function Home() {
  const user = (await getSessionUser())!;
  const t = await getTranslations("home");
  return (
    <div className="p-8">
      <h1 className="text-2xl font-semibold">{t("welcome", { name: user.name })}</h1>
      <p className="mt-1 text-muted">{t(`role.${user.role}`)}</p>
    </div>
  );
}
