import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { JsonLd } from "@/components/json-ld";
import { getPlatformConfig } from "@/lib/platform/config";
import { publicMeta, siteGraph } from "@/lib/seo";

/** Found by people looking for the way in; the sales page is what answers "a CRM for WhatsApp". */
export const generateMetadata = (): Promise<Metadata> => getTranslations("login").then((t) => publicMeta("/login", { title: t("metaTitle"), description: t("metaDescription") }));

export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <JsonLd data={await siteGraph(await getPlatformConfig(), (await getLocale()) === "en" ? "en" : "ar")} />
      {children}
    </>
  );
}
