import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { JsonLd } from "@/components/json-ld";
import { getPlatformConfig } from "@/lib/platform/config";
import { publicMeta, siteGraph } from "@/lib/seo";

/** The sign-in page is also the product's front door in search results. */
export const generateMetadata = (): Promise<Metadata> => publicMeta("/login");

export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <JsonLd data={await siteGraph(await getPlatformConfig(), (await getLocale()) === "en" ? "en" : "ar")} />
      {children}
    </>
  );
}
