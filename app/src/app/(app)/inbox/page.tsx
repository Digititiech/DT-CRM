import { getTranslations } from "next-intl/server";

export default async function InboxHome() {
  const t = await getTranslations("inbox");
  return <div className="flex h-full items-center justify-center text-muted">{t("pick")}</div>;
}
