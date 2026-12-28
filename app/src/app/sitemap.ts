import type { MetadataRoute } from "next";
import { getPlatformConfig } from "@/lib/platform/config";
import { hostOrigin } from "@/lib/seo";
import { publicPages } from "@/lib/seo-urls";

export const dynamic = "force-dynamic";

/** Every public page of the address it is asked on, in both languages. New help articles are in it by themselves. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { which } = await hostOrigin();
  return publicPages(await getPlatformConfig(), which).flatMap((p) => [p.ar, p.en].map((url) => ({ url, ...(p.at ? { lastModified: p.at } : {}), alternates: { languages: { ar: p.ar, en: p.en, "x-default": p.ar } } })));
}
