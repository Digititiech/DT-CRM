import { useLocale, useMessages, useTimeZone } from "next-intl";
import { asDateFormat, dates } from "@/lib/dates";

/** The company's way of writing dates, in client components and plain (not async) server ones. src/i18n/request.ts brings it with the texts. */
export function useDates() {
  return dates({ format: asDateFormat((useMessages() as { _dateFormat?: string })._dateFormat), locale: useLocale(), timeZone: useTimeZone() ?? "Asia/Dubai" });
}
