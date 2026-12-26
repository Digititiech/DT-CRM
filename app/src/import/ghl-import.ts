/**
 * GoHighLevel → DT-CRM importer. Read-only on GoHighLevel. Idempotent and
 * resumable: every record is keyed by its GHL id in import_map / external_id,
 * so running it again only adds what is new.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import * as s from "@/db/schema";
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
  type GhlCustomValue,
  type GhlMessage,
} from "./ghl-map";

type Log = (msg: string) => void;
type J = Record<string, unknown>;
const SRC = "ghl";
export const ARCHIVE_NUMBER_PHONE = "000000000000";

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
  const pairs: [string, string][] = [];
  for (const u of r.users ?? []) {
    const email = (u.email ?? "").trim().toLowerCase();
    if (!email) continue;
    const [existing] = await db.select({ id: s.user.id }).from(s.user).where(eq(s.user.email, email));
    let id = existing?.id;
    if (!id) {
      id = crypto.randomUUID();
      // Created inactive and without a password: an admin activates them and sets one.
      await db.insert(s.user).values({
        id,
        name: u.name ?? [u.firstName, u.lastName].filter(Boolean).join(" ") ?? email,
        email,
        role: u.roles?.role === "admin" ? "admin" : "agent", // GHL admins manage the company here too
        active: false,
      });
      created++;
    }
    pairs.push([u.id, id]);
  }
  await remember(db, "user", pairs);
  log(`users: ${pairs.length} mapped, ${created} created (inactive until an admin sets a password)`);
  return pairs.length;
}

/* ---------------- contacts ---------------- */

export async function importContacts(db: Db, ghl: GhlClient, fieldNames: Map<string, string>, log: Log) {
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
    for (const c of page) {
      const phone = normPhone(c.phone);
      if (!phone) {
        skipped++;
        continue;
      }
      const tags = ((c.tags as string[]) ?? []).map((t) => String(t).trim()).filter(Boolean);
      const custom = mapCustomValues(c.customFields as GhlCustomValue[], fieldNames, contactFields);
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
            custom: sql`excluded.custom || ${s.contact.custom}`,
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
    log(`contacts: ${total} imported${skipped ? `, ${skipped} without a usable phone skipped` : ""}`);
    const last = page[page.length - 1];
    searchAfter = last.searchAfter as unknown[] | undefined;
    if (!searchAfter || page.length < 500) break;
  }
  return { total, skipped };
}

/* ---------------- opportunities → tickets ---------------- */

export async function importOpportunities(db: Db, ghl: GhlClient, fieldNames: Map<string, string>, log: Log, now = new Date()) {
  const p = await ghl.request<{ pipelines?: { id: string; name: string; stages: { id: string; name: string }[] }[] }>("GET", "/opportunities/pipelines", {
    query: { locationId: ghl.locationId },
  });
  const pipeName = new Map((p.pipelines ?? []).map((x) => [x.id, x.name]));
  const stageName = new Map((p.pipelines ?? []).flatMap((x) => x.stages.map((st) => [st.id, st.name] as const)));
  const types = new Map((await db.select().from(s.workItemType)).map((t) => [t.key, t.id]));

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
      const target = mapPipelineStage(pipeName.get(String(o.pipelineId)) ?? "", stageName.get(String(o.pipelineStageId)) ?? "");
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
      const data = { ...mapCustomValues(o.customFields as GhlCustomValue[], fieldNames, typeFields(target.typeKey)), ...(target.data ?? {}) };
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
        .onConflictDoNothing({ target: [s.workItem.companyId, s.workItem.externalId] });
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
  const [n] = await db
    .insert(s.whatsappNumber)
    .values({ phone: ARCHIVE_NUMBER_PHONE, label: "سجل GoHighLevel", type: "customer_service", status: "archive", isHistory: true })
    .onConflictDoUpdate({ target: s.whatsappNumber.phone, set: { label: sql`${s.whatsappNumber.label}` } })
    .returning();
  return n.id;
}

const PROGRESS_KEY = "ghl_import_messages";

export async function importMessages(db: Db, ghl: GhlClient, log: Log, opts: { since?: string } = {}) {
  const archiveId = await ensureArchiveNumber(db);
  const [prog] = await db.select().from(s.setting).where(eq(s.setting.key, PROGRESS_KEY));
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
        rows.push({ ...row, conversationId: conv, sentByUserId: senders.get(m.userId ?? "") ?? null });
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
      .values({ key: PROGRESS_KEY, value: { lastDate: startDate } })
      .onConflictDoUpdate({ target: [s.setting.companyId, s.setting.key], set: { value: { lastDate: startDate }, updatedAt: new Date() } });
    log(`messages: ${total} read${unmatched ? `, ${unmatched} without an imported contact` : ""} (up to ${startDate})`);
    if (!r.nextCursor) break;
    cursor = r.nextCursor;
  }
  return { total, unmatched };
}
