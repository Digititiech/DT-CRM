import { sql } from "drizzle-orm";
import { withActor, type Actor, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { financeGaps } from "@/lib/finance/readiness";
import { getCompanySettings } from "@/lib/settings/company";
import { isNumber } from "@/lib/inbox/number-summary";

const HIDDEN_KEY = "setup.hidden";
const GUIDE_KEY = "setup.guide";

/** The steps a new company goes through, in order; `feature` is the settings permission that opens the step. */
export const SETUP_STEPS = [
  { key: "company", href: "/settings", feature: "company" },
  { key: "hours", href: "/settings?tab=region", feature: "company" },
  { key: "invoicing", href: "/start?step=basics", feature: "finance" },
  { key: "number", href: "/settings/numbers", feature: "numbers" },
  { key: "team", href: "/settings/users", feature: "users" },
  { key: "contacts", href: "/contacts/import", feature: "contacts" },
  { key: "template", href: "/settings/templates", feature: "templates" },
] as const;
export type SetupKey = (typeof SETUP_STEPS)[number]["key"];

async function progress(tx: Tx): Promise<Record<SetupKey, boolean>> {
  const [r] = await tx
    .select({
      company: sql<boolean>`EXISTS (SELECT 1 FROM setting WHERE key = 'settings.company' AND coalesce(value ->> 'legalNameAr', '') || coalesce(value ->> 'legalNameEn', '') <> '')`,
      number: sql<boolean>`EXISTS (SELECT 1 FROM whatsapp_number WHERE status = 'connected' AND type IN ('sales', 'customer_service', 'promotion'))`,
      team: sql<boolean>`(SELECT count(*) FROM "user" WHERE active AND company_id = app.cid()) > 1`,
      contacts: sql<boolean>`EXISTS (SELECT 1 FROM contact WHERE NOT is_group)`,
      template: sql<boolean>`EXISTS (SELECT 1 FROM message_template)`,
    })
    .from(sql`(SELECT 1) one`);
  // Currency and hours always have a value in force, chosen or given at the start: never listed as missing
  // (order of 2027-01-02, item 3). The list shows what they are instead.
  return { ...r, hours: true, invoicing: (await financeGaps(tx)).length === 0 };
}

/** What is done, read from the company's real data (never ticked by hand). Null once all done or hidden. */
export async function setupProgress(actor: Actor) {
  return withActor(actor, async (tx) => {
    const [h] = await tx.select({ hidden: sql<boolean>`EXISTS (SELECT 1 FROM setting WHERE key = ${HIDDEN_KEY})` }).from(sql`(SELECT 1) one`);
    if (h.hidden) return null;
    const done = await progress(tx);
    return Object.values(done).every(Boolean) ? null : { done, region: (await getCompanySettings(tx)).region };
  });
}

/* ------------------------------------------------------------ the guided setup (/start) */

export const GUIDE_STEPS = ["basics", "hours", "number", "template"] as const;
export type GuideStep = (typeof GUIDE_STEPS)[number];

/**
 * A company nobody has set up yet opens on the guided setup at its admin's first sign-in, so nothing missing is
 * discovered at the first invoice. Once: finishing it or leaving it for later is remembered, and a company that is
 * already at work never sees it by itself.
 */
export async function guideNeeded(actor: Actor): Promise<boolean> {
  if (actor.kind !== "user" || actor.role !== "admin") return false;
  return withActor(actor, async (tx) => {
    const [g] = await tx.select({ seen: sql<boolean>`EXISTS (SELECT 1 FROM setting WHERE key IN (${GUIDE_KEY}, ${HIDDEN_KEY}))` }).from(sql`(SELECT 1) one`);
    if (g.seen) return false;
    const p = await progress(tx);
    const [n] = await tx.select({ id: s.whatsappNumber.id }).from(s.whatsappNumber).where(isNumber).limit(1);
    return !p.company && !p.invoicing && !p.contacts && !p.template && !n;
  });
}

export async function guideSeen(actor: Actor) {
  if (actor.kind !== "user" || actor.role !== "admin") throw new Error("forbidden");
  await withActor(actor, (tx) => tx.insert(s.setting).values({ key: GUIDE_KEY, value: true }).onConflictDoNothing());
}

/** The company's admin put the list away; it does not come back. */
export async function hideSetup(actor: Actor) {
  if (actor.kind !== "user" || actor.role !== "admin") throw new Error("forbidden");
  await withActor(actor, (tx) => tx.insert(s.setting).values({ key: HIDDEN_KEY, value: true }).onConflictDoNothing());
}
