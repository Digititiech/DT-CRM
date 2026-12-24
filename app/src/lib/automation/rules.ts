import { asc, desc, eq } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";
import type { RuleAction, RuleCondition } from "@/db/schema";
import { TRIGGERS, type Trigger } from "./emit";

export type RuleInput = {
  name: string;
  trigger: Trigger;
  triggerFilter?: Record<string, string>;
  match?: "all" | "any";
  conditions?: RuleCondition[];
  actions: RuleAction[];
  elseActions?: RuleAction[];
  active?: boolean;
};

const OPS = new Set(["eq", "neq", "contains", "gte", "lte", "set", "unset", "has_tag", "no_tag"]);
const ACTIONS = new Set(["send_template", "send_text", "add_tag", "remove_tag", "create_task", "notify", "assign_owner", "create_item", "move_stage", "add_note", "wait"]);

/** Checks a rule before saving, so a broken rule can't reach the worker. */
export function validateRule(v: RuleInput) {
  if (!v.name?.trim()) throw new Error("name required");
  if (!TRIGGERS.includes(v.trigger)) throw new Error("unknown trigger");
  for (const c of v.conditions ?? []) if (!OPS.has(c.op) || (!c.field && !["has_tag", "no_tag"].includes(c.op))) throw new Error("bad condition");
  const all = [...v.actions, ...(v.elseActions ?? [])];
  if (!v.actions.length) throw new Error("add at least one action");
  for (const a of all) {
    if (!ACTIONS.has(a.type)) throw new Error(`unknown action ${a.type}`);
    if (a.type === "wait" && !(a.minutes > 0)) throw new Error("wait needs minutes");
    if ((a.type === "add_tag" || a.type === "remove_tag") && !a.tag?.trim()) throw new Error("tag required");
    if (a.type === "send_template" && !a.templateId) throw new Error("choose a template");
    if (a.type === "send_text" && !a.text?.trim()) throw new Error("message required");
    if (a.type === "create_task" && !a.title?.trim()) throw new Error("task title required");
    if (a.type === "notify" && (!a.users?.length || !a.text?.trim())) throw new Error("notify needs people and a text");
    if (a.type === "create_item" && !a.typeKey) throw new Error("choose a request type");
    if (a.type === "move_stage" && !a.stage) throw new Error("choose a stage");
  }
}

export async function listRules(actor: Actor) {
  return withActor(actor, (tx) => tx.select().from(s.automationRule).orderBy(asc(s.automationRule.position), asc(s.automationRule.createdAt)));
}

export async function getRule(actor: Actor, id: string) {
  return withActor(actor, async (tx) => (await tx.select().from(s.automationRule).where(eq(s.automationRule.id, id)))[0] ?? null);
}

export async function saveRule(actor: Actor, id: string | null, v: RuleInput) {
  validateRule(v);
  return withActor(actor, async (tx) => {
    const row = {
      name: v.name.trim(),
      trigger: v.trigger,
      triggerFilter: v.triggerFilter ?? {},
      match: v.match === "any" ? "any" : "all",
      conditions: v.conditions ?? [],
      actions: v.actions,
      elseActions: v.elseActions ?? [],
      active: v.active ?? true,
      updatedAt: new Date(),
    };
    const uid = actor.kind === "user" ? actor.userId : null;
    if (id) {
      const r = await tx.update(s.automationRule).set(row).where(eq(s.automationRule.id, id)).returning({ id: s.automationRule.id });
      if (!r.length) throw new Error("only a company admin can change automations");
      await tx.insert(s.auditLog).values({ actorUserId: uid, entity: "automation_rule", entityId: id, action: "updated", data: { name: row.name } });
      return id;
    }
    const [r] = await tx.insert(s.automationRule).values(row).returning({ id: s.automationRule.id });
    await tx.insert(s.auditLog).values({ actorUserId: uid, entity: "automation_rule", entityId: r.id, action: "created", data: { name: row.name } });
    return r.id;
  });
}

export async function setRuleActive(actor: Actor, id: string, active: boolean) {
  return withActor(actor, async (tx) => {
    const r = await tx.update(s.automationRule).set({ active, updatedAt: new Date() }).where(eq(s.automationRule.id, id)).returning({ id: s.automationRule.id });
    if (!r.length) throw new Error("only a company admin can change automations");
  });
}

export async function deleteRule(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const r = await tx.delete(s.automationRule).where(eq(s.automationRule.id, id)).returning({ id: s.automationRule.id });
    if (!r.length) throw new Error("only a company admin can change automations");
  });
}

/** Recent runs for the automations page. */
export async function recentJobs(actor: Actor, limit = 30) {
  return withActor(actor, (tx) =>
    tx
      .select({ id: s.automationJob.id, event: s.automationJob.event, status: s.automationJob.status, log: s.automationJob.log, error: s.automationJob.error, runAt: s.automationJob.runAt, ruleId: s.automationJob.ruleId })
      .from(s.automationJob)
      .orderBy(desc(s.automationJob.runAt))
      .limit(limit),
  );
}
