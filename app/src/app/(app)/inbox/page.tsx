import { getTranslations } from "next-intl/server";
import { requireFeature } from "@/lib/guard";
import { Icon } from "@/components/icons";

export default async function InboxHome() {
  await requireFeature("inbox");
  const t = await getTranslations("inbox");
  return (
    <div className="hidden flex-1 flex-col items-center justify-center gap-3 bg-chat text-muted md:flex">
      <Icon name="inbox" size={40} />
      <p>{t("pick")}</p>
    </div>
  );
}
