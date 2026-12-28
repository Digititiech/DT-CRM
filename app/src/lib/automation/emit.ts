import { stepDepth, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import type { EventKey } from "@/lib/flows/registry";

export { TRIGGERS, type Trigger } from "./triggers";

/**
 * Queues an event for the automation worker inside the caller's transaction,
 * so it only runs if the change that caused it is saved. Events caused by a flow
 * carry how deep the chain is.
 */
export async function emit(tx: Tx, event: EventKey, payload: Record<string, unknown>) {
  const depth = stepDepth();
  await tx.insert(s.automationJob).values({ event, payload: depth && payload.depth === undefined ? { ...payload, depth } : payload });
}
