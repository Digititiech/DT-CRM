/**
 * GoHighLevel → DT-CRM importer. Read-only on GoHighLevel. Idempotent and
 * resumable: every record is keyed by its GHL id in import_map / external_id,
 * so running it again only adds what is new.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import * as s from "@/db/schema";
import { CONTACT_FIELDS_KEY, type FieldDef } from "@/lib/work/defaults";
import { docLinks } from "@/lib/platform/ghl-documents";
import type { GhlClient } from "./ghl-client";
import {
  abandonedReasonOf,
  contactFields,
  isActive,
  isPhoneTag,
  mapCustomValues,
  mapMessage,
  mapPipelineStage,
  normPhone,
  statusOf,
  typeFields,
  type StageTarget,
  type GhlCustomValue,
  type GhlMessage,
} from "./ghl-map";

type Log = (msg: string) => void;
/**
 * The GoHighLevel location (company) records come from. Several locations can be imported into one
 * company; every customer, card and message keeps which one it came from.
 * `known`: the location runs the pipelines this importer has a hand-made mapping for; any other
 * location gets a workflow per pipeline, with its own names and stages.
 */
export type Loc = { id: string; name: string; known: boolean };
export const LOCATION_FIELD = "ghl_company";
export const locationOrigin = (id: string) => `ghl:${id}`;
type J = Record<string, unknown>;
const SRC = "ghl";

async function mapIds(db: Db, kind: string, externalIds: string[]) {
  const ids = [...new Set(externalIds.filter(Boolean))];
  if (!ids.length) return new Map<string, string>();
  const rows = await db
    .select()
    .from(s.importMap)
    .where(and(eq(s.importMap.source, SRC), eq(s.importMap.kind, kind), inArray(s.importMap.externalId, ids)));
  return new Map(rows.map((r) => [r.externalId, r.internalId]));
}

async function remember(db: Db, kind: string, pairs: [string, string][]) {
  if (!pairs.length) return;
  await db
    .insert(s.importMap)
    .values(pairs.map(([externalId, internalId]) => ({ source: SRC, kind, externalId, internalId })))
    .onConflictDoUpdate({
      target: [s.importMap.companyId, s.importMap.source, s.importMap.kind, s.importMap.externalId],
      set: { internalId: sql`excluded.internal_id` },
    });
}

/* ---------------- the location itself ---------------- */

type Pipeline = { id: string; name: string; stages?: { id: string; name: string }[] };
const loadPipelines = async (ghl: GhlClient) =>
  (await ghl.request<{ pipelines?: Pipeline[] }>("GET", "/opportunities/pipelines", { query: { locationId: ghl.locationId } })).pipelines ?? [];

/** The location's name (typed by the admin, else read from GoHighLevel, else its id) and whether its pipelines are the mapped ones. */
export async function loadLocation(ghl: GhlClient, typed: string | null | undefined, log: Log): Promise<Loc> {
  let name = typed?.trim() || "";
  if (!name) {
    try {
      const r = await ghl.request<{ location?: { name?: string } }>("GET", `/locations/${ghl.locationId}`);
      name = r.location?.name?.trim() || "";
    } catch {
      log("location name could not be read (the token has no locations.readonly scope); using the location id");
    }
  }
  const known = (await loadPipelines(ghl)).some((p) => p.name.trim().toLowerCase() === "call center");
  return { id: ghl.locationId, name: name || ghl.locationId, known };
}

/** Adds this location as an option of the "GoHighLevel company" field in a list of fields. */
function withLocationOption(fields: FieldDef[], loc: Loc, type: "select" | "multiselect"): FieldDef[] {
  const option = { value: loc.id, labelAr: loc.name, labelEn: loc.name };
  const cur = fields.find((f) => f.key === LOCATION_FIELD);
  if (!cur) return [...fields, { key: LOCATION_FIELD, labelAr: "الشركة في GoHighLevel", labelEn: "GoHighLevel company", type, options: [option], pinned: true }];
  return fields.map((f) => (f === cur ? { ...f, options: [...(f.options ?? []).filter((o) => o.value !== loc.id), option] } : f));
}

async function saveContactLocationField(db: Db, loc: Loc) {
  const [row] = await db.select().from(s.setting).where(eq(s.setting.key, CONTACT_FIELDS_KEY));
  const value = withLocationOption((row?.value as FieldDef[] | undefined) ?? [], loc, "multiselect");
  await db
    .insert(s.setting)
    .values({ key: CONTACT_FIELDS_KEY, value })
    .onConflictDoUpdate({ target: [s.setting.companyId, s.setting.key], set: { value, updatedAt: new Date() } });
}

/* ---------------- custom field names ---------------- */

export async function loadFieldNames(ghl: GhlClient) {
  const r = await ghl.request<{ customFields?: { id: string; name: string; model?: string }[] }>("GET", `/locations/${ghl.locationId}/customFields`, {
    query: { model: "all" },
  });
  return new Map((r.customFields ?? []).map((f) => [f.id, f.name]));
}

/* ---------------- users ---------------- */

export async function importUsers(db: Db, ghl: GhlClient, log: Log) {
  const r = await ghl.request<{ users?: { id: string; name?: string; firstName?: string; lastName?: string; email?: string; roles?: { role?: string } }[] }>(
    "GET",
    "/users/",
    { query: { locationId: ghl.locationId } },
  );
  let created = 0;
  let placeholders = 0;
  const before = await mapIds(db, "user", (r.users ?? []).map((u) => u.id));
  const pairs: [string, string][] = [];
  for (const u of r.users ?? []) {
    const email = (u.email ?? "").trim().toLowerCase();
    if (!email) continue;
    const [existing] = await db.select({ id: s.user.id }).from(s.user).where(eq(s.user.email, email));
    let id = existing?.id ?? before.get(u.id);
    if (!id) {
      id = crypto.randomUUID();
      // Created inactive and without a password: an admin activates them and sets one.
      const v = {
        id,
        name: u.name || [u.firstName, u.lastName].filter(Boolean).join(" ") || email,
        email,
        role: u.roles?.role === "admin" ? ("admin" as const) : ("agent" as const), // GHL admins manage the company here too
        active: false,
      };
      const [made] = await db.insert(s.user).values(v).onConflictDoNothing().returning({ id: s.user.id });
      if (!made) {
        // The email signs in to another company here. Keep the person (and what they own) under a
        // placeholder address; an admin gives them another email before activating them.
        await db.insert(s.user).values({ ...v, email: `${u.id.toLowerCase()}@import.invalid` });
        placeholders++;
      }
      created++;
    }
    pairs.push([u.id, id]);
  }
  await remember(db, "user", pairs);
  log(`users: ${pairs.length} mapped, ${created} created (inactive until an admin sets a password)${placeholders ? `, ${placeholders} with an email already used in another company (set a new email before activating)` : ""}`);
  return pairs.length;
}

/* ---------------- contacts ---------------- */

export async function importContacts(db: Db, ghl: GhlClient, fieldNames: Map<string, string>, log: Log, loc?: Loc) {
  if (loc) await saveContactLocationField(db, loc);
  const ours = loc && !loc.known ? [] : contactFields;
  let searchAfter: unknown[] | undefined;
  let total = 0;
  let skipped = 0;
  for (;;) {
    const r = await ghl.request<{ contacts?: J[] }>("POST", "/contacts/search", {
      body: {
        locationId: ghl.locationId,
        pageLimit: 500,
        sort: [{ field: "dateAdded", direction: "asc" }],
        ...(searchAfter ? { searchAfter } : {}),
      },
    });
    const page = r.contacts ?? [];
    if (!page.length) break;
    const users = await mapIds(
      db,
      "user",
      page.flatMap((c) => [String(c.assignedTo ?? ""), ...((c.followers as string[]) ?? [])]),
    );
    const pairs: [string, string][] = [];
    // Imported before: keep to the same record even if its phone was edited here since.
    const known = await mapIds(db, "contact", page.map((c) => String(c.id)));
    const phones = known.size ? new Map((await db.select({ id: s.contact.id, phone: s.contact.phone }).from(s.contact).where(inArray(s.contact.id, [...known.values()]))).map((x) => [x.id, x.phone])) : new Map<string, string>();
    for (const c of page) {
      const email = String(c.email ?? "").trim().toLowerCase();
      const real = normPhone(c.phone);
      // No phone but an email: kept, like a customer who only ever wrote by email.
      const phone = phones.get(known.get(String(c.id)) ?? "") ?? real ?? (/^[^\s@]+@[^\s@]+$/.test(email) ? `email:${email}` : null);
      if (!phone) {
        skipped++;
        continue;
      }
      const tags = ((c.tags as string[]) ?? []).map((t) => String(t).trim()).filter(Boolean);
      const custom = mapCustomValues(c.customFields as GhlCustomValue[], fieldNames, ours);
      if (loc) custom[LOCATION_FIELD] = [loc.id];
      const numberTags = tags.filter(isPhoneTag);
      if (numberTags.length) custom["ghl:whatsapp_numbers"] = numberTags;
      const name =
        (c.contactName as string) || [c.firstName, c.lastName].filter(Boolean).join(" ") || (c.companyName as string) || null;
      const owner = users.get(String(c.assignedTo ?? "")) ?? null;
      const created = c.dateAdded ? new Date(String(c.dateAdded)) : new Date();

      const [row] = await db
        .insert(s.contact)
        .values({
          phone,
          dnd: phone.startsWith("email:"),
          name: name && name !== phone ? name : null,
          email: (c.email as string) || null,
          source: (c.source as string) || "gohighlevel",
          ownerUserId: owner,
          custom,
          externalId: String(c.id),
          createdAt: created,
          updatedAt: c.dateUpdated ? new Date(String(c.dateUpdated)) : created,
        })
        .onConflictDoUpdate({
          // Already created by a WhatsApp message or an earlier run: fill gaps, keep our edits.
          target: [s.contact.companyId, s.contact.phone],
          set: {
            externalId: sql`coalesce(${s.contact.externalId}, excluded.external_id)`,
            name: sql`coalesce(${s.contact.name}, excluded.name)`,
            email: sql`coalesce(${s.contact.email}, excluded.email)`,
            ownerUserId: sql`coalesce(${s.contact.ownerUserId}, excluded.owner_user_id)`,
            custom: loc
              ? sql`excluded.custom || ${s.contact.custom} || jsonb_build_object(${LOCATION_FIELD}::text,
                  CASE WHEN coalesce(${s.contact.custom} -> ${LOCATION_FIELD}::text, '[]'::jsonb) ? ${loc.id}::text THEN ${s.contact.custom} -> ${LOCATION_FIELD}::text
                       ELSE coalesce(${s.contact.custom} -> ${LOCATION_FIELD}::text, '[]'::jsonb) || to_jsonb(${loc.id}::text) END)`
              : sql`excluded.custom || ${s.contact.custom}`,
          },
        })
        .returning({ id: s.contact.id });
      pairs.push([String(c.id), row.id]);

      const followers = ((c.followers as string[]) ?? []).map((f) => users.get(f)).filter((u): u is string => !!u && u !== owner);
      if (followers.length)
        await db.insert(s.contactFollower).values(followers.map((userId) => ({ contactId: row.id, userId }))).onConflictDoNothing();

      const plainTags = tags.filter((t) => !isPhoneTag(t));
      if (plainTags.length) {
        await db.insert(s.tag).values(plainTags.map((n) => ({ name: n }))).onConflictDoNothing();
        const tagRows = await db.select().from(s.tag).where(inArray(s.tag.name, plainTags));
        await db.insert(s.contactTag).values(tagRows.map((t) => ({ contactId: row.id, tagId: t.id }))).onConflictDoNothing();
      }
    }
    await remember(db, "contact", pairs);
    total += pairs.length;
    log(`contacts: ${total} imported${skipped ? `, ${skipped} without a usable phone or email skipped` : ""}`);
    const last = page[page.length - 1];
    searchAfter = last.searchAfter as unknown[] | undefined;
    if (!searchAfter || page.length < 500) break;
  }
  return { total, skipped };
}

/* ---------------- opportunities → tickets ---------------- */

export async function importOpportunities(db: Db, ghl: GhlClient, fieldNames: Map<string, string>, log: Log, now = new Date(), loc?: Loc) {
  const pipelines = await loadPipelines(ghl);
  const pipeName = new Map(pipelines.map((x) => [x.id, x.name]));
  const stageName = new Map(pipelines.flatMap((x) => (x.stages ?? []).map((st) => [st.id, st.name] as const)));
  const types = new Map((await db.select().from(s.workItemType)).map((t) => [t.key, t.id]));
  const labelled = new Set<string>(); // workflows that already list this location
  const labelType = async (typeId: string) => {
    if (!loc || labelled.has(typeId)) return;
    labelled.add(typeId);
    const [t] = await db.select({ fields: s.workItemType.fields }).from(s.workItemType).where(eq(s.workItemType.id, typeId));
    await db.update(s.workItemType).set({ fields: withLocationOption(t.fields as FieldDef[], loc, "select") }).where(eq(s.workItemType.id, typeId));
  };
  /** A pipeline without a hand-made mapping becomes a workflow of its own, with its own stages. */
  const mirror = async (pipelineId: string, stageId: string): Promise<StageTarget> => {
    const p = pipelines.find((x) => x.id === pipelineId);
    if (!loc || !p) return null;
    if (loc.known && p.name.trim().toLowerCase().startsWith("client with owner")) return null; // the owner/follower relation
    const key = `ghl_${p.id.toLowerCase()}`;
    const stages = p.stages?.length ? p.stages.map((x) => ({ key: x.id, nameAr: x.name, nameEn: x.name })) : [{ key: "new", nameAr: "جديد", nameEn: "New" }];
    if (!types.has(key)) {
      const name = `${p.name} - ${loc.name}`;
      const [t] = await db
        .insert(s.workItemType)
        .values({ key, nameAr: name, nameEn: name, stages, fields: [], rules: { statuses: ["open", "won", "lost", "abandoned"] }, position: 100 + types.size })
        .returning({ id: s.workItemType.id });
      types.set(key, t.id);
      log(`workflow added: ${name} (${stages.length} stages)`);
    }
    return { typeKey: key, stage: stages.some((x) => x.key === stageId) ? stageId : stages[0].key };
  };

  let startAfter: string | undefined;
  let startAfterId: string | undefined;
  const counts = { imported: 0, active: 0, archived: 0, skippedNoContact: 0, skippedPipeline: 0 };
  for (;;) {
    const r = await ghl.request<{ opportunities?: J[]; meta?: { startAfter?: number | string; startAfterId?: string } }>("GET", "/opportunities/search", {
      query: { location_id: ghl.locationId, limit: 100, startAfter, startAfterId, order: "added_asc" },
    });
    const page = r.opportunities ?? [];
    if (!page.length) break;
    const contacts = await mapIds(db, "contact", page.map((o) => String(o.contactId ?? "")));
    const users = await mapIds(db, "user", page.map((o) => String(o.assignedTo ?? "")));
    for (const o of page) {
      const target =
        (!loc || loc.known ? mapPipelineStage(pipeName.get(String(o.pipelineId)) ?? "", stageName.get(String(o.pipelineStageId)) ?? "") : null) ??
        (await mirror(String(o.pipelineId), String(o.pipelineStageId)));
      if (!target) {
        counts.skippedPipeline++;
        continue;
      }
      const contactId = contacts.get(String(o.contactId ?? ""));
      const typeId = types.get(target.typeKey);
      if (!contactId || !typeId) {
        counts.skippedNoContact++;
        continue;
      }
      await labelType(typeId);
      const data: Record<string, unknown> = { ...mapCustomValues(o.customFields as GhlCustomValue[], fieldNames, loc && !loc.known ? [] : typeFields(target.typeKey)), ...(target.data ?? {}), ...(loc ? { [LOCATION_FIELD]: loc.id } : {}) };
      const status = statusOf(o.status);
      const reason =
        status === "abandoned"
          ? abandonedReasonOf(data["ghl:Abandoned Reasons"] ?? data["ghl:Abandoned Note"])
          : status === "lost"
            ? ((data["ghl:Lost Reason Details"] as string) ?? null)
            : null;
      const last = new Date(String(o.lastStageChangeAt ?? o.updatedAt ?? o.createdAt ?? now.toISOString()));
      const active = status === "open" && isActive(last, now);
      if (active) counts.active++;
      else counts.archived++;
      await db
        .insert(s.workItem)
        .values({
          typeId,
          contactId,
          title: (o.name as string) || null,
          stage: target.stage,
          status,
          statusReason: reason,
          assigneeUserId: users.get(String(o.assignedTo ?? "")) ?? null,
          data,
          archivedAt: active ? null : now,
          lastActivityAt: last,
          externalId: `ghl:${o.id}`,
          createdAt: o.createdAt ? new Date(String(o.createdAt)) : last,
          updatedAt: last,
        })
        .onConflictDoUpdate({
          // Imported before: only the source company is filled in; everything else stays as it is here.
          target: [s.workItem.companyId, s.workItem.externalId],
          set: { data: loc ? sql`${s.workItem.data} || ${JSON.stringify({ [LOCATION_FIELD]: loc.id })}::jsonb` : sql`${s.workItem.data}` },
        });
      counts.imported++;
    }
    log(`opportunities: ${counts.imported} imported (${counts.active} active, ${counts.archived} archived)`);
    if (!r.meta?.startAfterId || page.length < 100) break;
    startAfter = String(r.meta.startAfter);
    startAfterId = r.meta.startAfterId;
  }
  return counts;
}

/* ---------------- messages (history archive) ---------------- */

export async function ensureArchiveNumber(db: Db) {
  // One history record per company. It carries no phone: phones are unique across all companies.
  const [have] = await db.select({ id: s.whatsappNumber.id }).from(s.whatsappNumber).where(eq(s.whatsappNumber.isHistory, true)).orderBy(s.whatsappNumber.createdAt).limit(1);
  if (have) return have.id;
  const [n] = await db.insert(s.whatsappNumber).values({ label: "سجل GoHighLevel", type: "customer_service", status: "archive", isHistory: true }).returning();
  return n.id;
}

/** How far the message export got, per location (one location must never start where another stopped). */
export const progressKey = (locationId: string) => `ghl_import_messages:${locationId}`;

export async function importMessages(db: Db, ghl: GhlClient, log: Log, opts: { since?: string } = {}) {
  const archiveId = await ensureArchiveNumber(db);
  const [prog] = await db.select().from(s.setting).where(eq(s.setting.key, progressKey(ghl.locationId)));
  let startDate = opts.since ?? ((prog?.value as { lastDate?: string } | undefined)?.lastDate || undefined);
  let cursor: string | undefined;
  const convByContact = new Map<string, string>();
  let total = 0;
  let unmatched = 0;
  for (;;) {
    let r: { messages?: GhlMessage[]; nextCursor?: string | null };
    try {
      r = await ghl.request("GET", "/conversations/messages/export", {
        query: { locationId: ghl.locationId, limit: 1000, sortBy: "createdAt", sortOrder: "asc", cursor, startDate: cursor ? undefined : startDate },
      });
    } catch (e) {
      // Cursors expire after two minutes; restart from the last saved date.
      if (cursor) {
        log(`cursor expired, resuming from ${startDate ?? "start"}`);
        cursor = undefined;
        continue;
      }
      throw e;
    }
    const page = r.messages ?? [];
    if (!page.length) break;
    const contacts = await mapIds(db, "contact", page.map((m) => m.contactId ?? ""));
    const senders = await mapIds(db, "user", page.map((m) => m.userId ?? ""));
    const rows: (typeof s.message.$inferInsert)[] = [];
    const lastAt = new Map<string, Date>();
    for (const m of page) {
      const contactId = contacts.get(m.contactId ?? "");
      if (!contactId) {
        unmatched++;
        continue;
      }
      let conv = convByContact.get(contactId);
      if (!conv) {
        const [c] = await db
          .insert(s.conversation)
          .values({ contactId, numberId: archiveId })
          .onConflictDoUpdate({ target: [s.conversation.contactId, s.conversation.numberId], set: { unreadCount: 0 } })
          .returning({ id: s.conversation.id });
        conv = c.id;
        convByContact.set(contactId, conv);
      }
      for (const row of mapMessage(m)) {
        rows.push({ ...row, conversationId: conv, sentByUserId: senders.get(m.userId ?? "") ?? null, origin: locationOrigin(ghl.locationId) });
        const prev = lastAt.get(conv);
        if (!prev || prev < row.createdAt) lastAt.set(conv, row.createdAt);
      }
    }
    for (let i = 0; i < rows.length; i += 500) await db.insert(s.message).values(rows.slice(i, i + 500)).onConflictDoNothing({ target: [s.message.companyId, s.message.externalId] });
    for (const [id, at] of lastAt)
      await db.update(s.conversation).set({ lastMessageAt: sql`greatest(${s.conversation.lastMessageAt}, ${at.toISOString()}::timestamptz)` }).where(eq(s.conversation.id, id));
    total += page.length;
    startDate = page[page.length - 1].dateAdded ?? startDate;
    await db
      .insert(s.setting)
      .values({ key: progressKey(ghl.locationId), value: { lastDate: startDate } })
      .onConflictDoUpdate({ target: [s.setting.companyId, s.setting.key], set: { value: { lastDate: startDate }, updatedAt: new Date() } });
    log(`messages: ${total} read${unmatched ? `, ${unmatched} without an imported contact` : ""} (up to ${startDate})`);
    if (!r.nextCursor) break;
    cursor = r.nextCursor;
  }
  return { total, unmatched };
}

/* ---------------- documents (file fields) ---------------- */

export const documentsKey = (locationId: string) => `ghl_import_documents:${locationId}`;

/**
 * GoHighLevel's search leaves file fields out, so the steps above never see them. This opens every
 * imported customer and card one by one and keeps the links found there under "ghl:<field name>".
 * Slow by nature (about 9 records a second, within GoHighLevel's limit), so it remembers its place.
 */
export async function importDocuments(db: Db, ghl: GhlClient, log: Log, opts: { paceMs?: number; batch?: number } = {}) {
  const r = await ghl.request<{ customFields?: { id: string; name: string; dataType?: string }[] }>("GET", `/locations/${ghl.locationId}/customFields`, { query: { model: "all" } });
  const fields = new Map((r.customFields ?? []).filter((f) => f.dataType === "FILE_UPLOAD" || f.dataType === "SIGNATURE").map((f) => [f.id, f.name]));
  const out = { checked: 0, records: 0, files: 0, knownMB: 0, unreadable: 0 };
  if (!fields.size) {
    log("documents: this location has no file fields");
    return out;
  }
  const key = documentsKey(ghl.locationId);
  const pace = opts.paceMs ?? 110;
  const batch = opts.batch ?? 200;
  type Place = { kind: "contact" | "card"; after: string; out: typeof out };
  const [saved] = await db.select().from(s.setting).where(eq(s.setting.key, key));
  let place: Place = (saved?.value as Place | undefined) ?? { kind: "contact", after: "", out };
  Object.assign(out, place.out);
  let bytes = out.knownMB * 1048576;
  let next = 0;
  let tested = false;
  const mine = (col: typeof s.contact.custom | typeof s.workItem.data, many: boolean) =>
    many
      ? sql`(${col} -> ${LOCATION_FIELD}::text IS NULL OR ${col} -> ${LOCATION_FIELD}::text ? ${ghl.locationId}::text)`
      : sql`(${col} -> ${LOCATION_FIELD}::text IS NULL OR ${col} ->> ${LOCATION_FIELD}::text = ${ghl.locationId}::text)`;

  for (;;) {
    const contact = place.kind === "contact";
    const rows: { ext: string; id: string }[] = contact
      ? await db
          .select({ ext: s.importMap.externalId, id: sql<string>`${s.contact.id}::text` })
          .from(s.importMap)
          .innerJoin(s.contact, sql`${s.contact.id}::text = ${s.importMap.internalId}`)
          .where(and(eq(s.importMap.source, SRC), eq(s.importMap.kind, "contact"), sql`${s.importMap.externalId} COLLATE "C" > ${place.after}`, mine(s.contact.custom, true)))
          .orderBy(sql`${s.importMap.externalId} COLLATE "C"`)
          .limit(batch)
      : (
          await db
            .select({ ext: s.workItem.externalId, id: sql<string>`${s.workItem.id}::text` })
            .from(s.workItem)
            .where(and(sql`${s.workItem.externalId} LIKE 'ghl:%'`, sql`${s.workItem.externalId} COLLATE "C" > ${place.after}`, mine(s.workItem.data, false)))
            .orderBy(sql`${s.workItem.externalId} COLLATE "C"`)
            .limit(batch)
        ).map((x) => ({ ext: x.ext!, id: x.id }));
    await Promise.all(
      rows.map(async (row) => {
        const at = Math.max(Date.now(), next);
        next = at + pace;
        await new Promise((ok) => setTimeout(ok, at - Date.now()));
        let values: GhlCustomValue[] = [];
        try {
          const id = row.ext.replace(/^ghl:/, "");
          const j = contact
            ? (await ghl.request<{ contact?: { customFields?: GhlCustomValue[] } }>("GET", `/contacts/${id}`)).contact
            : (await ghl.request<{ opportunity?: { customFields?: GhlCustomValue[] } }>("GET", `/opportunities/${id}`)).opportunity;
          values = j?.customFields ?? [];
        } catch (e) {
          // Deleted there since, or it belongs to another location. A refused token or an outage stops the job.
          if (!/ (400|403|404|422): /.test(e instanceof Error ? e.message : "")) throw e;
          out.unreadable++;
          return;
        }
        const found: Record<string, unknown> = {};
        for (const v of values) {
          const name = fields.get(v.id);
          const raw = v.value ?? v.field_value ?? v.fieldValue ?? (v as { fieldValueFiles?: unknown }).fieldValueFiles;
          const links = name ? docLinks(raw) : [];
          if (!links.length) continue;
          found[`ghl:${name}`] = raw;
          out.files += links.length;
          bytes += links.reduce((a, l) => a + (l.size ?? 0), 0);
          if (!tested) {
            tested = true;
            log(`documents: the first link answers ${await ghl.probe(links[0].url, false)} without the token, ${await ghl.probe(links[0].url, true)} with it`);
          }
        }
        if (!Object.keys(found).length) return;
        out.records++;
        const add = JSON.stringify(found);
        if (contact) await db.update(s.contact).set({ custom: sql`${add}::jsonb || ${s.contact.custom}` }).where(eq(s.contact.id, row.id));
        else await db.update(s.workItem).set({ data: sql`${add}::jsonb || ${s.workItem.data}` }).where(eq(s.workItem.id, row.id));
      }),
    );
    out.checked += rows.length;
    out.knownMB = Math.round((bytes / 1048576) * 10) / 10;
    const done = rows.length < batch;
    if (done && !contact) break;
    place = done ? { kind: "card", after: "", out } : { kind: place.kind, after: rows[rows.length - 1].ext, out };
    await db
      .insert(s.setting)
      .values({ key, value: place })
      .onConflictDoUpdate({ target: [s.setting.companyId, s.setting.key], set: { value: place, updatedAt: new Date() } });
    log(`documents: ${out.checked} records opened, ${out.files} files (${out.knownMB} MB) in ${out.records} of them`);
  }
  await db.delete(s.setting).where(eq(s.setting.key, key)); // done: the next run looks at everything again
  log(`documents: finished, ${out.files} files (${out.knownMB} MB); links only, nothing downloaded`);
  return out;
}
