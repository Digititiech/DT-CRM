import { sql } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";

const HIDDEN_KEY = "setup.hidden";

/** The steps a new company goes through, in order; `feature` is the settings permission that opens the step. */
export const SETUP_STEPS = [
  { key: "company", href: "/settings", feature: "company" },
  { key: "hours", href: "/settings?tab=region", feature: "company" },
  { key: "number", href: "/settings/numbers", feature: "numbers" },
  { key: "team", href: "/settings/users", feature: "users" },
  { key: "contacts", href: "/contacts/import", feature: "contacts" },
  { key: "template", href: "/settings/templates", feature: "templates" },
] as const;
export type SetupKey = (typeof SETUP_STEPS)[number]["key"];

/** What is done, read from the company's real data (never ticked by hand). Null once all done or hidden. */
export async function setupProgress(actor: Actor): Promise<Record<SetupKey, boolean> | null> {
  return withActor(actor, async (tx) => {
    const [r] = await tx
      .select({
        hidden: sql<boolean>`EXISTS (SELECT 1 FROM setting WHERE key = ${HIDDEN_KEY})`,
        company: sql<boolean>`EXISTS (SELECT 1 FROM setting WHERE key = 'settings.company' AND coalesce(value ->> 'legalNameAr', '') || coalesce(value ->> 'legalNameEn', '') <> '')`,
        hours: sql<boolean>`EXISTS (SELECT 1 FROM setting WHERE key = 'settings.region')`,
        number: sql<boolean>`EXISTS (SELECT 1 FROM whatsapp_number WHERE status = 'connected' AND type IN ('sales', 'customer_service', 'promotion'))`,
        team: sql<boolean>`(SELECT count(*) FROM "user" WHERE active AND company_id = app.cid()) > 1`,
        contacts: sql<boolean>`EXISTS (SELECT 1 FROM contact WHERE NOT is_group)`,
        template: sql<boolean>`EXISTS (SELECT 1 FROM message_template)`,
      })
      .from(sql`(SELECT 1) one`);
    const { hidden, ...done } = r;
    return hidden || Object.values(done).every(Boolean) ? null : done;
  });
}

/** The company's admin put the list away; it does not come back. */
export async function hideSetup(actor: Actor) {
  if (actor.kind !== "user" || actor.role !== "admin") throw new Error("forbidden");
  await withActor(actor, (tx) => tx.insert(s.setting).values({ key: HIDDEN_KEY, value: true }).onConflictDoNothing());
}
