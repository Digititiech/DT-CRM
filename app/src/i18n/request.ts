import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";

export const locales = ["ar", "en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "ar";

export function dirOf(locale: string) {
  return locale === "ar" ? "rtl" : "ltr";
}

export default getRequestConfig(async () => {
  const c = (await cookies()).get("locale")?.value;
  const locale: Locale = c === "en" ? "en" : defaultLocale;
  return {
    locale,
    timeZone: "Asia/Dubai",
    now: new Date(),
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
