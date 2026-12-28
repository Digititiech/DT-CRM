import { getTranslations } from "next-intl/server";

const SOURCES = ["staff", "form_staff", "form_link", "form_embed", "form", "automation", "api", "import", "platform"] as const;
type Source = (typeof SOURCES)[number];

/**
 * Who opened the card and from where. An employee's name shows only when the card was made inside the
 * program: by hand, or with a form the employee opened from it. A form link or a form on a website is the customer's.
 */
export async function CardOrigin({ item, names, form, dt }: { item: { source: string | null; createdByUserId: string | null; createdByName: string | null }; names: Map<string, string>; form: string | null; dt: string }) {
  const t = await getTranslations("work.item");
  const src = (SOURCES as readonly string[]).includes(item.source ?? "") ? (item.source as Source) : null;
  if (!src) return null;
  const inside = src === "staff" || src === "form_staff";
  const current = item.createdByUserId ? (names.get(item.createdByUserId) ?? item.createdByName) : null;
  const who = inside ? (current ?? (item.createdByName ? t("formerStaff", { name: item.createdByName }) : "—")) : t(`by_${src}`);
  return (
    <div className="flex flex-col gap-0.5">
      <dt className={dt}>{t("createdBy")}</dt>
      <dd className="font-medium">
        {who}
        <span className="block text-xs font-normal text-muted">
          {t(`from_${src}`)}
          {form && <> · <bdi>{form}</bdi></>}
        </span>
      </dd>
    </div>
  );
}
