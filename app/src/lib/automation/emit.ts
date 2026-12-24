import type { Tx } from "@/db/client";
import * as s from "@/db/schema";

import type { Trigger } from "./triggers";
export { TRIGGERS, type Trigger } from "./triggers";

/**
 * Queues an event for the automation worker inside the caller's transaction,
 * so it only runs if the change that caused it is saved.
 */
export async function emit(tx: Tx, event: Trigger, payload: Record<string, unknown>) {
  await tx.insert(s.automationJob).values({ event, payload });
}
