import { asc, eq, sql } from "drizzle-orm";
import { withActor, type Actor, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { CONTACT_FIELDS_KEY, type FieldDef } from "@/lib/work/defaults";
import { cleanFields, TypeError_, type TypeInput } from "@/lib/work/types-admin";

const isAdmin = (a: Actor) => a.kind === "system" || a.role === "admin" || a.role === "manager";
const forbid = (a: Actor) => {
  if (!isAdmin(a)) throw new TypeError_(null, "not allowed");
};

/** Customer fields with how many customers have a value in each. */
export async function listContactFields(actor: Actor) {
  forbid(actor);
  return withActor(actor, async (tx) => {
    const [row] = await tx.select().from(s.setting).where(eq(s.setting.key, CONTACT_FIELDS_KEY));
    const usage = await tx.execute<{ k: string; n: number }>(
      sql`SELECT k, count(*)::int AS n FROM contact, jsonb_each(coalesce(custom, '{}'::jsonb)) AS e(k, v)
          WHERE v IS NOT NULL AND v <> 'null'::jsonb AND v <> '""'::jsonb AND v <> '[]'::jsonb GROUP BY k`,
    );
    const fields = (row?.value ?? []) as FieldDef[];
    // Imported values with no field yet (stored as "ghl:<name>"): offered for adoption.
    const hidden = usage.rows
      .filter((r) => r.k.startsWith("ghl:") && r.k !== "ghl:whatsapp_numbers" && !fields.some((f) => f.key === r.k))
      .sort((a, b) => b.n - a.n)
      .map((r) => ({ key: r.k, name: r.k.slice(4), n: r.n }));
    return { fields, usage: Object.fromEntries(usage.rows.map((r) => [r.k, r.n])) as Record<string, number>, hidden };
  });
}

/**
 * Saves the customer field list. A removed field disappears from screens and
 * forms, but customers' values stay stored (nothing is deleted).
 */
export async function saveContactFields(actor: Actor, input: TypeInput["fields"]) {
  forbid(actor);
  return withActor(actor, (tx) => saveContactFieldsIn(tx, actor, input));
}
/** The same inside a transaction that is already open. `newKeys`: a new field keeps the key it came with (the API's caller names it). */
export async function saveContactFieldsIn(tx: Tx, actor: Actor | { kind: "system" }, input: TypeInput["fields"], opts: { newKeys?: boolean } = {}) {
  const [row] = await tx.select().from(s.setting).where(eq(s.setting.key, CONTACT_FIELDS_KEY));
  const fields = cleanFields(input, (row?.value ?? []) as FieldDef[], opts.newKeys);
  await tx
    .insert(s.setting)
    .values({ key: CONTACT_FIELDS_KEY, value: fields })
    .onConflictDoUpdate({ target: [s.setting.companyId, s.setting.key], set: { value: fields, updatedAt: new Date() } });
  await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "setting", entityId: CONTACT_FIELDS_KEY, action: "contact_fields.updated", data: { count: fields.length } });
  return fields;
}

/* ---------------- tags ---------------- */

export async function listTagsForAdmin(actor: Actor) {
  forbid(actor);
  return withActor(actor, (tx) =>
    tx
      .select({ id: s.tag.id, name: s.tag.name, n: sql<number>`(SELECT count(*)::int FROM contact_tag ct WHERE ct.tag_id = "tag"."id")` })
      .from(s.tag)
      .orderBy(asc(s.tag.name)),
  );
}

export async function createTag(actor: Actor, name: string) {
  forbid(actor);
  const n = name.trim().slice(0, 60);
  if (!n) throw new TypeError_("name", "name required");
  return withActor(actor, async (tx) => {
    await tx.insert(s.tag).values({ name: n }).onConflictDoNothing();
  });
}

/** Renames a tag; renaming onto an existing tag merges the two. */
export async function renameTag(actor: Actor, id: string, name: string) {
  forbid(actor);
  const n = name.trim().slice(0, 60);
  if (!n) throw new TypeError_("name", "name required");
  return withActor(actor, async (tx) => {
    const [other] = await tx.select({ id: s.tag.id }).from(s.tag).where(eq(s.tag.name, n));
    if (other && other.id !== id) {
      await tx.execute(sql`INSERT INTO contact_tag (company_id, contact_id, tag_id) SELECT company_id, contact_id, ${other.id} FROM contact_tag WHERE tag_id = ${id} ON CONFLICT DO NOTHING`);
      await tx.delete(s.contactTag).where(eq(s.contactTag.tagId, id));
      await tx.delete(s.tag).where(eq(s.tag.id, id));
      return "merged" as const;
    }
    await tx.update(s.tag).set({ name: n }).where(eq(s.tag.id, id));
    return "renamed" as const;
  });
}

/** Deletes a tag and takes it off every customer (the customers stay). */
export async function deleteTag(actor: Actor, id: string) {
  forbid(actor);
  return withActor(actor, async (tx) => {
    await tx.delete(s.contactTag).where(eq(s.contactTag.tagId, id));
    const r = await tx.delete(s.tag).where(eq(s.tag.id, id)).returning({ name: s.tag.name });
    if (r.length) await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "tag", entityId: id, action: "tag.deleted", data: { name: r[0].name } });
  });
}

/** The company's customer field definitions (any signed-in user; row security scopes the company). */
export async function contactFieldDefs(tx: Parameters<Parameters<typeof withActor>[1]>[0]): Promise<FieldDef[]> {
  return ((await tx.select().from(s.setting).where(eq(s.setting.key, CONTACT_FIELDS_KEY)))[0]?.value ?? []) as FieldDef[];
}
