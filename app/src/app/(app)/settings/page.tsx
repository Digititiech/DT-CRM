import { asc, eq } from "drizzle-orm";
import { actorOf, requireUser } from "@/lib/auth";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { getCompanySettings } from "@/lib/settings/company";
import { GeneralSettings } from "./general-settings";

export default async function General() {
  const u = await requireUser();
  const { settings, people } = await withActor(actorOf(u), async (tx) => ({
    settings: await getCompanySettings(tx),
    people: await tx.select({ id: s.user.id, name: s.user.name }).from(s.user).where(eq(s.user.active, true)).orderBy(asc(s.user.name)),
  }));
  return <GeneralSettings initial={settings} people={people} />;
}
