import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { dirOf } from "@/i18n/request";
import { getPlatformConfig } from "@/lib/platform/config";
import { siteUrl } from "@/lib/seo";
import "./globals.css";

/** Closed to search engines by default: pages meant for them open themselves with publicMeta() (lib/seo.ts). */
export async function generateMetadata(): Promise<Metadata> {
  const cfg = await getPlatformConfig().catch(() => null);
  const v = cfg ? `?v=${encodeURIComponent(cfg.brand.logo ?? "0")}` : "";
  return {
    metadataBase: new URL(siteUrl()),
    title: cfg?.general.name ?? "DT-CRM",
    robots: { index: false, follow: false },
    icons: { icon: [48, 96, 192].map((n) => ({ url: `/brand-icon/${n}.png${v}`, sizes: `${n}x${n}`, type: "image/png" })), apple: { url: `/brand-icon/180.png${v}`, sizes: "180x180" } },
    verification: { ...(cfg?.seo.google ? { google: cfg.seo.google } : {}), ...(cfg?.seo.bing ? { other: { "msvalidate.01": cfg.seo.bing } } : {}) },
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} dir={dirOf(locale)} className="h-full antialiased">
      <body className="min-h-full">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
