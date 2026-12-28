import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";
import { LANG_HEADER } from "@/lib/seo-paths";

export const locales = ["ar", "en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "ar";

export function dirOf(locale: string) {
  return locale === "ar" ? "rtl" : "ltr";
}

export default getRequestConfig(async ({ locale: asked }) => {
  // An English address (/en/…) is English for everyone; elsewhere the person's own choice counts.
  // getTranslations({ locale }) asks for a language by name: a form opened with ?lang=en, or both languages side by side.
  const c = asked ?? (await headers()).get(LANG_HEADER) ?? (await cookies()).get("locale")?.value;
  const locale: Locale = c === "en" ? "en" : defaultLocale;
  return {
    locale,
    timeZone: "Asia/Dubai",
    now: new Date(),
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
