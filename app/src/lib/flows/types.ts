/** Shapes of a flow (client-safe, no imports with side effects). */
import type { ActionType, EventKey, DateSource } from "./registry";

export type FlowOp =
  | "eq" | "neq" | "contains" | "not_contains" | "starts" | "ends" | "in"
  | "gt" | "gte" | "lt" | "lte" | "set" | "unset"
  | "before" | "after" | "last_days" | "next_days" | "has_tag" | "no_tag";
export type FlowCond = { field: string; op: FlowOp; value?: string };

export type Audience =
  | { kind: "none" }
  | { kind: "list"; listId: string }
  | { kind: "tag"; tag: string }
  | { kind: "cards"; typeKey: string; stage?: string };

export type FlowTrigger =
  | { kind: "event"; event: EventKey; filter?: Record<string, string> }
  | { kind: "schedule"; freq: "once" | "daily" | "weekly" | "monthly" | "yearly"; time: string; date?: string; weekdays?: number[]; day?: number; month?: number; audience: Audience }
  | { kind: "date"; source: DateSource; field?: string; typeKey?: string; offsetDays: number; time: string; repeat: "none" | "monthly" | "yearly" }
  | { kind: "manual" };

export type DocLineInput = { itemId?: string; description?: string; qty?: string; price?: string };
export type FlowStep = {
  id: string;
  type: ActionType;
  /** Values of the step's inputs, by input key (see the registry). */
  with: Record<string, unknown>;
  /** What to do when the step fails for good. */
  onError?: "stop" | "continue";
  // "if" only
  match?: "all" | "any";
  conditions?: FlowCond[];
  then?: FlowStep[];
  else?: FlowStep[];
};

export type FlowDef = {
  trigger: FlowTrigger;
  match: "all" | "any";
  conditions: FlowCond[];
  steps: FlowStep[];
  options: {
    /** always | once per customer ever | not while a run for the same customer is still going */
    reentry: "always" | "once" | "not_while_running";
    /** The manager allows this flow to issue documents and record money by itself. */
    allowFinance: boolean;
    /** Runs stop by themselves when one of these happens to the same customer (or the same invoice). */
    stopOn: EventKey[];
  };
};

export type FlowRefs = { contactId?: string; workItemId?: string; docId?: string; paymentId?: string; conversationId?: string; event?: Record<string, unknown> };
/** Place in the step tree: [2] = third step; [2,"then",0] = first step of its "then" branch. */
export type FlowCursor = (number | "then" | "else")[];

export type FlowIssue = { stepId?: string; code: string; field?: string };

export const EMPTY_FLOW: FlowDef = {
  trigger: { kind: "event", event: "contact.created" },
  match: "all",
  conditions: [],
  steps: [],
  options: { reentry: "always", allowFinance: false, stopOn: [] },
};

export function* walkSteps(steps: FlowStep[]): Generator<FlowStep> {
  for (const st of steps) {
    yield st;
    if (st.type === "if") {
      yield* walkSteps(st.then ?? []);
      yield* walkSteps(st.else ?? []);
    }
  }
}
