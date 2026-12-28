import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PlatformFooter } from "@/components/brand/brand";
import { BrandProvider } from "@/components/brand/brand-context";
import { JsonLd } from "@/components/json-ld";
import { getPlatformConfig } from "@/lib/platform/config";
import { publicMeta, siteGraph } from "@/lib/seo";
import { needsSetup } from "@/lib/setup";

export const dynamic = "force-dynamic";

/** Found by people looking for the way in; the sales page is what answers "a CRM for WhatsApp". */
export const generateMetadata = (): Promise<Metadata> => getTranslations("login").then((t) => publicMeta("/login", { title: t("metaTitle"), description: t("metaDescription") }));

/** On a fresh server, sends the first visitor to the one-time setup page. Brand, support and legal links come from Platform → Settings. */
export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  if (await needsSetup()) redirect("/setup");
  const cfg = await getPlatformConfig();
  return (
    <BrandProvider value={{ name: cfg.general.name, logo: cfg.brand.logo ?? null }}>
      <JsonLd data={await siteGraph(cfg, (await getLocale()) === "en" ? "en" : "ar")} />
      {children}
      <PlatformFooter className="fixed inset-x-0 bottom-0 bg-white/90" />
    </BrandProvider>
  );
}
