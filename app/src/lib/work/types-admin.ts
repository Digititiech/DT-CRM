import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { withActor, type Actor, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import type { FieldDef, StageDef, TypeDef } from "./defaults";

/**
 * Request types editor (spec §5.1: "admin-configurable work-item types").
 * Keys never change once made: requests, rules and filters refer to them;
 * the office renames, reorders, adds and removes.
 */
export class TypeError_ extends Error {
  constructor(
    public field: string | null,
    message: string,
  ) {
    super(message);
  }
}

export type TypeInput = {
  nameAr: string;
  nameEn: string;
  stages: (Partial<StageDef> & { nameAr: string; nameEn: string })[];
  fields: (Partial<FieldDef> & { labelAr: string; labelEn: string; type: FieldDef["type"] })[];
  rules: TypeDef["rules"];
  /** Where requests in a removed stage go: { removedStageKey: targetStageKey }. */
  moveTo?: Record<string, string>;
};

const FIELD_TYPES: FieldDef["type"][] = ["text", "longtext", "number", "money", "date", "select", "multiselect", "file", "phone", "email"];
const STATUSES = ["open", "won", "lost", "abandoned"] as const;

const isAdmin = (a: Actor) => a.kind === "system" || a.role === "admin" || a.role === "manager";
const rand = () => randomBytes(3).toString("hex");
const slug = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);

/** All types (hidden ones too) with open-request counts per stage, for the editor. */
export async function listTypesForAdmin(actor: Actor) {
  if (!isAdmin(actor)) throw new TypeError_(null, "not allowed");
  return withActor(actor, async (tx) => {
    const types = await tx.select().from(s.workItemType).orderBy(asc(s.workItemType.position), asc(s.workItemType.nameAr));
    const counts = await tx
      .select({ typeId: s.workItem.typeId, stage: s.workItem.stage, n: sql<number>`count(*)::int` })
      .from(s.workItem)
      .where(sql`${s.workItem.archivedAt} is null`)
      .groupBy(s.workItem.typeId, s.workItem.stage);
    return types.map((t) => ({
      ...t,
      stages: t.stages as StageDef[],
      fields: t.fields as FieldDef[],
      rules: t.rules as TypeDef["rules"],
      perStage: Object.fromEntries(counts.filter((c) => c.typeId === t.id).map((c) => [c.stage, c.n])) as Record<string, number>,
      total: counts.filter((c) => c.typeId === t.id).reduce((a, c) => a + c.n, 0),
    }));
  });
}


/** Validates and keys a field list (request types and customer fields share it). Existing keys are kept. */
export function cleanFields(input: TypeInput["fields"], existingFields: FieldDef[] | null, newKeys = false): FieldDef[] {
  const existing = existingFields ? { fields: existingFields } : null;
  const fieldKeys = new Set<string>();
  return input.map((f) => {
    if (!f.labelAr?.trim()) throw new TypeError_("fields", "every field needs a name");
    if (!FIELD_TYPES.includes(f.type)) throw new TypeError_("fields", "unknown field type");
    // Values imported from GoHighLevel live under "ghl:<name>"; adopting one keeps that key.
    const known = f.key && (existing?.fields.find((e) => e.key === f.key) || f.key.startsWith("ghl:") || (newKeys && /^[a-z][a-z0-9_]*$/.test(f.key)));
    let key = known ? f.key! : slug(f.labelEn || "") || `f_${rand()}`;
    while (fieldKeys.has(key) || (!known && existing?.fields.some((e) => e.key === key))) key = `${key}_${rand()}`;
    fieldKeys.add(key);
    const out: FieldDef = { key, labelAr: f.labelAr.trim(), labelEn: (f.labelEn || f.labelAr).trim(), type: f.type };
    if (f.required) out.required = true;
    if (f.pinned) out.pinned = true;
    if (f.type === "select" || f.type === "multiselect") {
      const opts = (f.options ?? []).filter((o) => o.labelAr?.trim());
      if (!opts.length) throw new TypeError_("fields", "a list field needs options");
      out.options = opts.map((o) => ({ value: o.value || slug(o.labelEn || "") || `o_${rand()}`, labelAr: o.labelAr.trim(), labelEn: (o.labelEn || o.labelAr).trim() }));
    }
    return out;
  });
}

function validate(v: TypeInput, existing: { stages: StageDef[]; fields: FieldDef[] } | null) {
  if (!v.nameAr?.trim()) throw new TypeError_("nameAr", "name required");
  if (!v.stages?.length) throw new TypeError_("stages", "at least one stage");
  const stageKeys = new Set<string>();
  const stages: StageDef[] = v.stages.map((st) => {
    if (!st.nameAr?.trim()) throw new TypeError_("stages", "every stage needs a name");
    const key = st.key && (existing?.stages.some((e) => e.key === st.key) || /^[a-z0-9_]+$/.test(st.key)) ? st.key : `s_${rand()}`;
    if (stageKeys.has(key)) throw new TypeError_("stages", "duplicate stage");
    stageKeys.add(key);
    return { key, nameAr: st.nameAr.trim(), nameEn: (st.nameEn || st.nameAr).trim() };
  });
  const fields = cleanFields(v.fields ?? [], existing?.fields ?? null);
  const statuses = STATUSES.filter((x) => x === "open" || v.rules?.statuses?.includes(x));
  const rules: TypeDef["rules"] = {
    statuses,
    lostNeedsReason: statuses.includes("lost") && !!v.rules?.lostNeedsReason,
    abandonedReasons: statuses.includes("abandoned") ? (v.rules?.abandonedReasons ?? []).map((r) => r.trim()).filter(Boolean).slice(0, 30) : [],
    lostReasons: statuses.includes("lost") ? [...new Set((v.rules?.lostReasons ?? []).map((r) => r.trim()).filter(Boolean))].slice(0, 30) : [],
    titleTemplate: (v.rules?.titleTemplate ?? "").trim().slice(0, 200) || undefined,
  };
  return { nameAr: v.nameAr.trim(), nameEn: (v.nameEn || v.nameAr).trim(), stages, fields, rules };
}

/** Creates (key null) or updates a type. Removing a stage that holds requests needs `moveTo`. */
export async function saveType(actor: Actor, key: string | null, v: TypeInput) {
  if (!isAdmin(actor)) throw new TypeError_(null, "not allowed");
  return withActor(actor, async (tx) => {
    const [cur] = key ? await tx.select().from(s.workItemType).where(eq(s.workItemType.key, key)) : [];
    if (key && !cur) throw new TypeError_(null, "not found");
    const clean = validate(v, cur ? { stages: cur.stages as StageDef[], fields: cur.fields as FieldDef[] } : null);
    if (!cur) {
      let newKey = slug(clean.nameEn) || `type_${rand()}`;
      if ((await tx.select({ id: s.workItemType.id }).from(s.workItemType).where(eq(s.workItemType.key, newKey))).length) newKey = `${newKey}_${rand()}`;
      const [{ n }] = await tx.select({ n: sql<number>`coalesce(max(position), 0)::int` }).from(s.workItemType);
      const [row] = await tx.insert(s.workItemType).values({ key: newKey, ...clean, position: n + 1 }).returning();
      await audit(tx, actor, row.id, "type.created", { key: newKey });
      return newKey;
    }
    const removed = (cur.stages as StageDef[]).filter((st) => !clean.stages.some((n) => n.key === st.key)).map((st) => st.key);
    if (removed.length) {
      const busy = await tx
        .select({ stage: s.workItem.stage, n: sql<number>`count(*)::int` })
        .from(s.workItem)
        .where(and(eq(s.workItem.typeId, cur.id), inArray(s.workItem.stage, removed)))
        .groupBy(s.workItem.stage);
      for (const b of busy) {
        const to = v.moveTo?.[b.stage];
        if (!to || !clean.stages.some((st) => st.key === to)) throw new TypeError_("stages", `stage has requests:${b.stage}:${b.n}`);
        await tx.update(s.workItem).set({ stage: to, updatedAt: new Date() }).where(and(eq(s.workItem.typeId, cur.id), eq(s.workItem.stage, b.stage)));
      }
    }
    await tx.update(s.workItemType).set(clean).where(eq(s.workItemType.id, cur.id));
    await audit(tx, actor, cur.id, "type.updated", { key, removedStages: removed });
    return cur.key;
  });
}

/** Hides or shows a type on the boards (requests are kept). */
export async function setTypeActive(actor: Actor, key: string, active: boolean) {
  if (!isAdmin(actor)) throw new TypeError_(null, "not allowed");
  return withActor(actor, async (tx) => {
    const r = await tx.update(s.workItemType).set({ active }).where(eq(s.workItemType.key, key)).returning({ id: s.workItemType.id });
    if (!r.length) throw new TypeError_(null, "not found");
    await audit(tx, actor, r[0].id, active ? "type.shown" : "type.hidden", { key });
  });
}

/** Board tab order. */
export async function reorderTypes(actor: Actor, keys: string[]) {
  if (!isAdmin(actor)) throw new TypeError_(null, "not allowed");
  return withActor(actor, async (tx) => {
    for (const [i, k] of keys.entries()) await tx.update(s.workItemType).set({ position: i + 1 }).where(eq(s.workItemType.key, k));
  });
}

async function audit(tx: Tx, actor: Actor, id: string, action: string, data: Record<string, unknown>) {
  await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "work_item_type", entityId: id, action, data });
}
