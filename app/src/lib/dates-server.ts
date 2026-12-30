import { getLocale, getMessages, getTimeZone } from "next-intl/server";
import { eq } from "drizzle-orm";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { actorOf, getSessionUser } from "@/lib/auth";
import { asDateFormat, dates, DEFAULT_DATE_FORMAT, type DateFormat } from "@/lib/dates";

/** The same for async server components. `format`: the company's own, on a page its customers open. */
export async function getDates(format?: DateFormat) {
  return dates({ format: format ?? asDateFormat((await getMessages() as { _dateFormat?: string })._dateFormat), locale: await getLocale(), timeZone: await getTimeZone() });
}

/** What the signed-in person's company chose; the default for visitors and platform pages. */
export async function companyDateFormat(): Promise<DateFormat> {
  try {
    const u = await getSessionUser();
    if (!u?.companyId) return DEFAULT_DATE_FORMAT;
    const [r] = await withActor(actorOf(u as Parameters<typeof actorOf>[0]), (tx) => tx.select({ v: s.setting.value }).from(s.setting).where(eq(s.setting.key, "settings.region")));
    return asDateFormat((r?.v as { dateFormat?: string } | undefined)?.dateFormat);
  } catch {
    return DEFAULT_DATE_FORMAT;
  }
}
