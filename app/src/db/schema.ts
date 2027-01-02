import type { FlowCursor, FlowDef, FlowRefs } from "@/lib/flows/types";
import {
  pgTable,
  pgEnum,
  text,
  timestamp,
  boolean,
  uuid,
  jsonb,
  integer,
  numeric,
  date,
  bigserial,
  bigint,
  primaryKey,
  uniqueIndex,
  index,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/* ---------- Companies (tenants) ---------- */

/** One row per customer company on the platform. Not tenant-scoped itself. */
export const company = pgTable("company", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  status: text("status").notNull().default("active"), // active | trial | paused | suspended | cancelled | archived
  /** Archived companies are deleted for good at purge_at (48 h), restorable until then. */
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  purgeAt: timestamp("purge_at", { withTimezone: true }),
  /** Package: basic | pro | full (see lib/platform/plans.ts). */
  plan: text("plan").notNull().default("full"),
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  /** Paid until; after a 7-day grace the company is suspended automatically. */
  subscriptionEndsAt: timestamp("subscription_ends_at", { withTimezone: true }),
  /** A temporary pause: when it began, an optional automatic resume, whether the paid/trial clock is extended by the pause, and the status to go back to. */
  pausedAt: timestamp("paused_at", { withTimezone: true }),
  resumeAt: timestamp("resume_at", { withTimezone: true }),
  pauseExtends: boolean("pause_extends").notNull().default(true),
  statusBefore: text("status_before"),
  /** Full stop (cancelled): sign-in and sending stop; data kept until the company is deleted. */
  stoppedAt: timestamp("stopped_at", { withTimezone: true }),
  /** The platform operator's own company: its CRM for subscribers and prospects. Never paused, stopped or deleted. */
  isOperator: boolean("is_operator").notNull().default(false),
  /** The demo account: sample data, nothing ever leaves it (no WhatsApp, campaigns or mail). */
  isDemo: boolean("is_demo").notNull().default(false),
  /** Platform team's own notes about the company (never shown to it). */
  notes: text("notes"),
  /** Feature key -> enabled. Missing key = enabled (see lib/permissions/features.ts). */
  features: jsonb("features").notNull().default({}),
  /** e.g. { users: 10, numbers: 6 } */
  limits: jsonb("limits").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Every business row belongs to a company. The default reads the company of the
 * current transaction (set by withActor), and RLS checks it, so a row can never
 * be written into another company.
 */
const companyId = () =>
  uuid("company_id")
    .notNull()
    .default(sql`app.cid()`)
    .references(() => company.id, { onDelete: "cascade" });


/* ---------- Auth (Better Auth tables) ---------- */

export const roleEnum = pgEnum("role", ["admin", "manager", "agent"]);

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** Signs in to one account (unique among rows with no loginUserId); a shared person's employee rows repeat it. */
  email: text("email").notNull(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: roleEnum("role").notNull().default("agent"),
  /** Null for platform-only accounts. */
  companyId: uuid("company_id").default(sql`app.cid()`).references(() => company.id, { onDelete: "cascade" }),
  /** Platform level: null | "admin" | "staff". */
  platformRole: text("platform_role"),
  /** Feature key -> "hidden" | "read" | "write", plus extras (see lib/permissions). */
  permissions: jsonb("permissions").notNull().default({}),
  /** The WhatsApp number this employee sends from unless they pick another. */
  defaultNumberId: uuid("default_number_id").references((): AnyPgColumn => whatsappNumber.id, { onDelete: "set null" }),
  /** The largest discount this employee gives without a manager, in percent; null = the company's general cap. */
  maxDiscountPct: numeric("max_discount_pct", { precision: 5, scale: 2 }),
  /** Platform staff: which platform areas they may use (see lib/platform/staff.ts). */
  platformPermissions: jsonb("platform_permissions").notNull().default({}),
  /** Set on the employee rows of a person who works in several companies: the row that signs in (see lib/platform/people.ts). */
  loginUserId: text("login_user_id").references((): AnyPgColumn => user.id),
  /** Sign-in rows: the company they last worked in, opened at the next sign-in. */
  lastCompanyId: uuid("last_company_id").references(() => company.id, { onDelete: "set null" }),
  locale: text("locale").notNull().default("ar"),
  phone: text("phone"), // the user's own WhatsApp number, for alerts
  active: boolean("active").notNull().default(true),
  twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** View of the rows that can sign in; the only users the sign-in service (Better Auth) may see. */
export const loginUser = pgTable("login_user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: roleEnum("role").notNull().default("agent"),
  locale: text("locale").notNull().default("ar"),
  active: boolean("active").notNull().default(true),
  twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  /** Company a platform user is working inside (switch company). */
  activeCompanyId: uuid("active_company_id").references(() => company.id, { onDelete: "set null" }),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Authenticator-app sign-in (Better Auth two-factor plugin). Secret and backup codes are encrypted by it. */
export const twoFactor = pgTable(
  "two_factor",
  {
    id: text("id").primaryKey(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    verified: boolean("verified").notNull().default(true),
    failedVerificationCount: integer("failed_verification_count").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
  },
  (t) => [index("two_factor_user_idx").on(t.userId)],
);

/* ---------- Settings ---------- */

export const setting = pgTable(
  "setting",
  {
    companyId: companyId(),
    key: text("key").notNull(),
    value: jsonb("value").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.key] })],
);

/* ---------- WhatsApp numbers ---------- */

export const numberTypeEnum = pgEnum("number_type", ["sales", "customer_service", "promotion", "email", "instagram", "messenger", "whatsapp_meta"]);

export const whatsappNumber = pgTable("whatsapp_number", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: companyId(),
  phone: text("phone"), // E.164 without +. Filled from WhatsApp when linked, only through app.claim_phone: linked in one company at a time.
  label: text("label").notNull(),
  type: numberTypeEnum("type").notNull(),
  ownerUserId: text("owner_user_id").references(() => user.id),
  deviceId: text("device_id").unique(), // GOWA device id
  status: text("status").notNull().default("disconnected"),
  /** Why the last link was refused: the phone is linked in another company, or is another number of this one. */
  linkRefused: text("link_refused").$type<"in_use" | "own">(),
  /** The company's one history record: chats of deleted numbers live here, read by each customer's responsible employee. */
  isHistory: boolean("is_history").notNull().default(false),
  /** Set when a past-number record is being deleted for good; the worker removes it in batches. */
  deletingAt: timestamp("deleting_at", { withTimezone: true }),
  lastStatusAt: timestamp("last_status_at", { withTimezone: true }),
  /** Chat history pulled from the provider: null = not yet, set when the last pass finished. */
  historySyncedAt: timestamp("history_synced_at", { withTimezone: true }),
  historyRequestedAt: timestamp("history_requested_at", { withTimezone: true }),
  /** When this number's chats were last read: a message arrived, or the regular check succeeded. */
  lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Server settings of an email account (its whatsapp_number row has type "email"). */
export const emailAccount = pgTable("email_account", {
  numberId: uuid("number_id")
    .primaryKey()
    .references(() => whatsappNumber.id, { onDelete: "cascade" }),
  companyId: companyId(),
  address: text("address").notNull(),
  fromName: text("from_name").notNull().default(""),
  imapHost: text("imap_host").notNull(),
  imapPort: integer("imap_port").notNull().default(993),
  smtpHost: text("smtp_host").notNull(),
  smtpPort: integer("smtp_port").notNull().default(465),
  username: text("username").notNull(),
  passSealed: text("pass_sealed").notNull(),
  uidValidity: bigint("uid_validity", { mode: "number" }),
  lastUid: bigint("last_uid", { mode: "number" }).notNull().default(0),
  lastCheckAt: timestamp("last_check_at", { withTimezone: true }),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A company's official sign-in with Meta. Tokens are sealed (lib/meta) and wiped when the link is removed. */
export const metaConnection = pgTable("meta_connection", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: companyId(),
  family: text("family").$type<"social" | "whatsapp">().notNull().default("social"),
  metaUserId: text("meta_user_id").notNull(),
  /** What was shared at Meta, to choose from: names and ids, no tokens. */
  available: jsonb("available").$type<{ kind: "page" | "instagram"; id: string; name: string; picture: string | null; pageId?: string }[]>().notNull().default([]),
  metaUserName: text("meta_user_name"),
  tokenSealed: text("token_sealed"),
  scopes: text("scopes").array().notNull().default([]),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  status: text("status").$type<"connected" | "broken" | "removed">().notNull().default("connected"),
  lastError: text("last_error"),
  connectedBy: text("connected_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A page, Instagram account or official WhatsApp number of a company. The database allows each in one company only. */
export const metaAsset = pgTable("meta_asset", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: companyId(),
  connectionId: uuid("connection_id").notNull().references(() => metaConnection.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"page" | "instagram" | "whatsapp">().notNull(),
  externalId: text("external_id").notNull(),
  parentExternalId: text("parent_external_id"),
  name: text("name").notNull(),
  pictureUrl: text("picture_url"),
  tokenSealed: text("token_sealed"),
  numberId: uuid("number_id").references(() => whatsappNumber.id, { onDelete: "set null" }),
  modules: jsonb("modules").$type<Record<string, boolean>>().notNull().default({}),
  status: text("status").$type<"connected" | "broken" | "unlinked">().notNull().default("connected"),
  lastError: text("last_error"),
  lastEventAt: timestamp("last_event_at", { withTimezone: true }),
  linkedAt: timestamp("linked_at", { withTimezone: true }).notNull().defaultNow(),
  unlinkedAt: timestamp("unlinked_at", { withTimezone: true }),
});

/** WhatsApp private ids (…@lid) learned from events, so chats sent by LID reach the right customer. */
export const whatsappLid = pgTable(
  "whatsapp_lid",
  {
    companyId: companyId(),
    lid: text("lid").notNull(),
    phone: text("phone").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.lid] })],
);

/** Users who answer conversations on a number (e.g. customer-service agents). */
export const numberHandler = pgTable(
  "number_handler",
  {
    companyId: companyId(),
    numberId: uuid("number_id")
      .notNull()
      .references(() => whatsappNumber.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.numberId, t.userId] })],
);

/* ---------- Contacts ---------- */

export const contact = pgTable(
  "contact",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    phone: text("phone").notNull(), // E.164 without +; unique per company
    name: text("name"),
    email: text("email"),
    locale: text("locale"),
    source: text("source"),
    ownerUserId: text("owner_user_id").references(() => user.id),
    custom: jsonb("custom").notNull().default({}),
    /** Do not disturb: no bulk sends and no automated messages (UAE PDPL opt-out). */
    dnd: boolean("dnd").notNull().default(false),
    dndAt: timestamp("dnd_at", { withTimezone: true }),
    /** Where consent to be contacted came from, e.g. { source: "form", formName, at }. */
    consent: jsonb("consent"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /** A WhatsApp group (phone holds its id, …@g.us). */
    isGroup: boolean("is_group").notNull().default(false),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }),
    externalId: text("external_id"), // GoHighLevel id after import
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("contact_owner_idx").on(t.ownerUserId),
    index("contact_company_activity_idx").on(t.companyId, t.lastActivityAt),
    uniqueIndex("contact_company_phone_uq").on(t.companyId, t.phone),
    uniqueIndex("contact_company_external_uq").on(t.companyId, t.externalId),
  ],
);

export const contactFollower = pgTable(
  "contact_follower",
  {
    companyId: companyId(),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.contactId, t.userId] }), index("follower_user_idx").on(t.userId)],
);

export const tag = pgTable(
  "tag",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    name: text("name").notNull(),
  },
  (t) => [uniqueIndex("tag_company_name_uq").on(t.companyId, t.name)],
);

export const contactTag = pgTable(
  "contact_tag",
  {
    companyId: companyId(),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tag.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.contactId, t.tagId] })],
);

/* ---------- Conversations ---------- */

export const conversation = pgTable(
  "conversation",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    numberId: uuid("number_id")
      .notNull()
      .references(() => whatsappNumber.id),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
    /** Customer messages the responsible employee has not read yet. */
    unreadCount: integer("unread_count").notNull().default(0),
    /** The customer's address on this channel when it is not their main phone (a merged second phone). */
    peerPhone: text("peer_phone").notNull().default(""),
  },
  (t) => [uniqueIndex("conversation_contact_number_uq").on(t.contactId, t.numberId, t.peerPhone)],
);

/** Other phones (or "email:…") of a customer, kept when two records are merged. */
export const contactPhone = pgTable(
  "contact_phone",
  {
    companyId: companyId(),
    phone: text("phone").notNull(),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.phone] }), index("contact_phone_contact_idx").on(t.contactId)],
);

/** Per-user star on a conversation ("Starred" tab). */
export const conversationStar = pgTable(
  "conversation_star",
  {
    companyId: companyId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.conversationId] })],
);

export const directionEnum = pgEnum("direction", ["in", "out"]);

export const message = pgTable(
  "message",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    externalId: text("external_id"), // WhatsApp message id, unique per company
    direction: directionEnum("direction").notNull(),
    kind: text("kind").notNull().default("text"), // text|image|video|audio|document|location|note
    body: text("body"),
    mediaPath: text("media_path"),
    mediaMime: text("media_mime"),
    status: text("status").notNull().default("received"),
    sentByUserId: text("sent_by_user_id").references(() => user.id),
    /** The message this one quotes (WhatsApp reply). */
    replyToId: uuid("reply_to_id").references((): AnyPgColumn => message.id, { onDelete: "set null" }),
    forwarded: boolean("forwarded").notNull().default(false),
    /** Set for messages waiting to be sent later (status "scheduled"). */
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    /** User ids mentioned with @ in an internal note. */
    mentions: jsonb("mentions").notNull().default([]),
    /** In a WhatsApp group: who wrote the message. */
    senderName: text("sender_name"),
    senderPhone: text("sender_phone"),
    /** For outgoing messages no employee typed: phone | automation | campaign | api | finance. */
    origin: text("origin"),
    /** Email channel: subject and Message-ID (threading). */
    emailSubject: text("email_subject"),
    emailMessageId: text("email_message_id"),
    /** Outgoing: when it reached the customer's phone, and when they read it. */
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    /** Outgoing: read by the customer. Incoming: read by our side (who, and whether in the program or on the phone). */
    readAt: timestamp("read_at", { withTimezone: true }),
    readByUserId: text("read_by_user_id"),
    /** When to tell WhatsApp that a customer's message was read; null = nothing to tell. */
    receiptAt: timestamp("receipt_at", { withTimezone: true }),
    readVia: text("read_via"), // app | phone
    /** A recorded voice note (not an attached sound file), and its length. */
    voice: boolean("voice").notNull().default(false),
    durationSec: integer("duration_sec"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("message_conversation_idx").on(t.conversationId, t.createdAt),
    index("message_scheduled_idx").on(t.status, t.scheduledAt),
    uniqueIndex("message_company_external_uq").on(t.companyId, t.externalId),
  ],
);

/* ---------- Work items (tickets) ---------- */

export const workItemType = pgTable("work_item_type", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: companyId(),
  key: text("key").notNull(),
  nameAr: text("name_ar").notNull(),
  nameEn: text("name_en").notNull(),
  /** [{ key, nameAr, nameEn, kind: "open"|"won"|"lost"|"done" }] */
  stages: jsonb("stages").notNull(),
  /** [{ key, labelAr, labelEn, type, options? , required? }] */
  fields: jsonb("fields").notNull().default([]),
  /** e.g. { lostReasons: [...], abandonedReasons: [...] } */
  rules: jsonb("rules").notNull().default({}),
  position: integer("position").notNull().default(0),
  active: boolean("active").notNull().default(true),
}, (t) => [uniqueIndex("work_item_type_company_key_uq").on(t.companyId, t.key)]);

export const workItemStatusEnum = pgEnum("work_item_status", ["open", "won", "lost", "abandoned"]);

export const workItem = pgTable(
  "work_item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    ref: bigserial("ref", { mode: "number" }).notNull().unique(),
    typeId: uuid("type_id")
      .notNull()
      .references(() => workItemType.id),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    title: text("title"),
    stage: text("stage").notNull(),
    status: workItemStatusEnum("status").notNull().default("open"),
    statusReason: text("status_reason"),
    /** When it was won, lost or abandoned (null while open): for time-to-close reports. */
    closedAt: timestamp("closed_at", { withTimezone: true }),
    assigneeUserId: text("assignee_user_id").references(() => user.id),
    formerAssigneeName: text("former_assignee_name"), // set when the assignee (a closed card) was deleted
    data: jsonb("data").notNull().default({}),
    /** Where it came from: staff, form_staff (a form an employee opened inside), form_link, form_embed, form (old: unknown), automation, api, import, platform. */
    source: text("source"),
    createdByUserId: text("created_by_user_id").references(() => user.id, { onDelete: "set null" }), // only for staff and form_staff
    createdByName: text("created_by_name"), // kept after the employee is deleted
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
    externalId: text("external_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("work_item_company_external_uq").on(t.companyId, t.externalId),
    index("work_item_board_idx").on(t.typeId, t.archivedAt, t.stage),
    index("work_item_assignee_idx").on(t.assigneeUserId),
    index("work_item_contact_idx").on(t.contactId),
    index("work_item_created_by_idx").on(t.createdByUserId),
  ],
);

export const workItemWatcher = pgTable(
  "work_item_watcher",
  {
    companyId: companyId(),
    workItemId: uuid("work_item_id")
      .notNull()
      .references(() => workItem.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.workItemId, t.userId] })],
);

/* ---------- Notifications & audit ---------- */

export const notification = pgTable(
  "notification",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    link: text("link"),
    readAt: timestamp("read_at", { withTimezone: true }),
    /** Set when the worker has handled phone push for this row (sent or skipped). */
    pushedAt: timestamp("pushed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notification_user_idx").on(t.userId, t.readAt)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    /** Null for platform-level events. */
    companyId: uuid("company_id").default(sql`app.cid()`).references(() => company.id, { onDelete: "cascade" }),
    actorUserId: text("actor_user_id"),
    entity: text("entity").notNull(),
    entityId: text("entity_id").notNull(),
    action: text("action").notNull(),
    data: jsonb("data").notNull().default({}),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_entity_idx").on(t.entity, t.entityId)],
);

/* ---------- Import bookkeeping ---------- */

/** Maps external ids (e.g. GoHighLevel) to ours, so imports are resumable and idempotent. */
export const importMap = pgTable(
  "import_map",
  {
    companyId: companyId(),
    source: text("source").notNull(), // "ghl"
    kind: text("kind").notNull(), // user | contact | opportunity | field
    externalId: text("external_id").notNull(),
    internalId: text("internal_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.source, t.kind, t.externalId] })],
);

export const taskStatusEnum = pgEnum("task_status", ["open", "done"]);

/** A to-do for one person, optionally linked to a customer, a request or a conversation. */
export const task = pgTable(
  "task",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    title: text("title").notNull(),
    notes: text("notes"),
    dueAt: timestamp("due_at", { withTimezone: true }),
    remindMinutes: integer("remind_minutes"),
    remindedAt: timestamp("reminded_at", { withTimezone: true }),
    assigneeUserId: text("assignee_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdByUserId: text("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
    contactId: uuid("contact_id").references(() => contact.id, { onDelete: "set null" }),
    workItemId: uuid("work_item_id").references(() => workItem.id, { onDelete: "set null" }),
    conversationId: uuid("conversation_id").references(() => conversation.id, { onDelete: "set null" }),
    /** manual | automation | mention | message */
    source: text("source").notNull().default("manual"),
    status: taskStatusEnum("status").notNull().default("open"),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("task_assignee_idx").on(t.assigneeUserId, t.status, t.dueAt), index("task_due_idx").on(t.status, t.dueAt)],
);

export const importStatusEnum = pgEnum("import_status", ["queued", "running", "done", "failed"]);

/**
 * A GoHighLevel import started by a platform admin and run by the worker.
 * Platform-level (no RLS, like `company`): only platform code reads it. The token
 * is stored encrypted and wiped when the job ends.
 */
export const importJob = pgTable(
  "import_job",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => company.id, { onDelete: "cascade" }),
    createdByUserId: text("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
    status: importStatusEnum("status").notNull().default("queued"),
    steps: jsonb("steps").$type<string[]>().notNull(),
    since: text("since"),
    locationId: text("location_id").notNull(),
    /** The company's name in GoHighLevel: typed, or read from there when the job runs. */
    locationName: text("location_name"),
    tokenEnc: text("token_enc"),
    log: text("log").notNull().default(""),
    report: jsonb("report"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("import_job_status_idx").on(t.status, t.createdAt)],
);

/**
 * Platform-wide settings (key → JSON), e.g. the platform's outgoing mail server.
 * Platform-level, no RLS: only platform code reads it. Secrets inside are sealed.
 */
export const platformSetting = pgTable("platform_setting", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * One-time links to set a password (invite) or reset it. Only a SHA-256 of the
 * token is stored, so a database copy cannot be used to sign in.
 */
export const passwordToken = pgTable(
  "password_token",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    purpose: text("purpose").notNull(), // invite | reset
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("password_token_user_idx").on(t.userId)],
);

/** Every email the system tried to send: who, what, and whether it went out. */
export const mailLog = pgTable(
  "mail_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").references(() => company.id, { onDelete: "cascade" }),
    to: text("to").notNull(),
    kind: text("kind").notNull(),
    status: text("status").notNull(), // sent | failed | skipped
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("mail_log_created_idx").on(t.createdAt)],
);

/** Internal notes on a request (with @mentions). Visible to whoever can see the request's customer. */
export const workItemNote = pgTable(
  "work_item_note",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    workItemId: uuid("work_item_id")
      .notNull()
      .references(() => workItem.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    mentions: jsonb("mentions").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("work_item_note_item_idx").on(t.workItemId, t.createdAt)],
);

/** Message templates with variables ({{contact.name}}…), Arabic and English. */
export const messageTemplate = pgTable(
  "message_template",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    name: text("name").notNull(),
    category: text("category"),
    bodyAr: text("body_ar").notNull().default(""),
    bodyEn: text("body_en").notNull().default(""),
    /** Optional image or PDF sent with the text (the text becomes its caption). */
    attachmentPath: text("attachment_path"),
    attachmentMime: text("attachment_mime"),
    attachmentName: text("attachment_name"),
    createdByUserId: text("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("message_template_company_name_uq").on(t.companyId, t.name)],
);

export type FormFieldDef = {
  key: string;
  labelAr: string;
  labelEn: string;
  type: "text" | "longtext" | "number" | "phone" | "email" | "select" | "multiselect" | "date" | "file" | "rating";
  required?: boolean;
  options?: { value: string; labelAr: string; labelEn: string }[];
  /** Where the answer goes: contact.name | contact.email | contact.phone | contact.custom.<key> | item.<key> | item.title | none */
  mapsTo: string;
};

/** Public intake forms. A submission attaches to an existing customer or creates one, and can open a request. */
export const form = pgTable(
  "form",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    titleAr: text("title_ar").notNull().default(""),
    titleEn: text("title_en").notNull().default(""),
    introAr: text("intro_ar").notNull().default(""),
    introEn: text("intro_en").notNull().default(""),
    fields: jsonb("fields").$type<FormFieldDef[]>().notNull().default([]),
    /** Request type to open on submit (work_item_type.key), or null for contact-only forms. */
    createTypeKey: text("create_type_key"),
    /** This form's own card title, e.g. "{phone} | {answer.priority} | {created}"; empty = the workflow's template. */
    cardTitleTemplate: text("card_title_template"),
    tag: text("tag"),
    /** Who counts as the same customer on this form (phone, email, both, allow); null = the company's rule. */
    duplicateRule: text("duplicate_rule"),
    thanksAr: text("thanks_ar").notNull().default("شكراً لك، وصلنا طلبك وسنتواصل معك قريباً."),
    thanksEn: text("thanks_en").notNull().default("Thank you, we received your request and will contact you soon."),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("form_company_slug_uq").on(t.companyId, t.slug)],
);

export const formSubmission = pgTable(
  "form_submission",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    formId: uuid("form_id")
      .notNull()
      .references(() => form.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").references(() => contact.id, { onDelete: "cascade" }),
    workItemId: uuid("work_item_id").references(() => workItem.id, { onDelete: "set null" }),
    data: jsonb("data").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("form_submission_form_idx").on(t.formId, t.createdAt), index("form_submission_contact_idx").on(t.contactId)],
);

export type RuleCondition = { field: string; op: "eq" | "neq" | "contains" | "gte" | "lte" | "set" | "unset" | "has_tag" | "no_tag"; value?: string };
/** Which number an automatic message goes from: the customer's current chat, their responsible employee's, or one number (its id). */
export type SendFrom = "chat" | "owner" | (string & {});
export type RuleAction =
  | { type: "send_template"; templateId: string; from?: SendFrom }
  | { type: "send_text"; text: string; from?: SendFrom }
  | { type: "add_tag"; tag: string }
  | { type: "remove_tag"; tag: string }
  | { type: "create_task"; title: string; assignee: "owner" | "item_assignee" | string; dueHours?: number }
  | { type: "notify"; users: string[]; text: string }
  | { type: "assign_owner"; userId: "default" | string }
  | { type: "create_item"; typeKey: string; title?: string }
  | { type: "move_stage"; stage: string }
  | { type: "add_note"; text: string }
  | { type: "wait"; minutes: number };

/** Trigger → When (conditions, all/any) → Then (actions in order) → Otherwise (optional). */
export const automationRule = pgTable(
  "automation_rule",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    name: text("name").notNull(),
    active: boolean("active").notNull().default(true),
    trigger: text("trigger").notNull(),
    /** Narrows the trigger: { formId }, { typeKey }, { stage }, { status }, { numberId }… */
    triggerFilter: jsonb("trigger_filter").$type<Record<string, string>>().notNull().default({}),
    match: text("match").notNull().default("all"),
    conditions: jsonb("conditions").$type<RuleCondition[]>().notNull().default([]),
    actions: jsonb("actions").$type<RuleAction[]>().notNull().default([]),
    elseActions: jsonb("else_actions").$type<RuleAction[]>().notNull().default([]),
    position: integer("position").notNull().default(0),
    runs: integer("runs").notNull().default(0),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("automation_rule_trigger_idx").on(t.companyId, t.trigger, t.active)],
);

/**
 * Work for the automation worker: an event to match against rules, or a rule
 * run resuming after a wait (ruleId + step + branch set).
 */
export const automationJob = pgTable(
  "automation_job",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    event: text("event").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    ruleId: uuid("rule_id").references(() => automationRule.id, { onDelete: "cascade" }),
    branch: text("branch"),
    step: integer("step").notNull().default(0),
    runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    log: jsonb("log").$type<string[]>().notNull().default([]),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("automation_job_due_idx").on(t.status, t.runAt)],
);

/**
 * Promotion campaigns (spec §6.6): a template sent to a filtered audience from
 * the promotion number, in small batches inside working hours, under a daily
 * cap; customers who opted out (DND) are always skipped.
 */
export type CampaignAudience = {
  tags?: string[];
  ownerUserId?: string | null;
  activeDays?: number | null;
  numberIds?: string[];
  /** Customers picked by hand on the customers page. */
  contactIds?: string[];
  /** The customers page's filter (its query string), for "everyone in these results". */
  contactQuery?: string;
  /** Customers added on top of the filters ("add to a saved campaign" on the customers page). */
  extraIds?: string[];
  /** Whole customers-page filters added on top ("all N results"). */
  extraQueries?: string[];
};
/**
 * How a campaign sends. "now" and "scheduled" send to everyone as one steady
 * stream (a message every gapMin–gapMax seconds); "drip" sends batches of
 * batchSize with waitMin–waitMax minutes between them. Sending happens only on
 * the chosen days between from and to (or in the company's working hours),
 * stops at endAt, and never passes dailyCap messages a day.
 */
export type CampaignSchedule = {
  mode: "now" | "scheduled" | "drip";
  endAt?: string | null;
  companyHours?: boolean;
  days?: ("sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat")[];
  from?: string;
  to?: string;
  batchSize?: number;
  waitMin?: number;
  waitMax?: number;
  gapMin?: number;
  gapMax?: number;
  dailyCap?: number;
};
export const campaign = pgTable(
  "campaign",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    name: text("name").notNull(),
    templateId: uuid("template_id").references(() => messageTemplate.id, { onDelete: "set null" }),
    /** The campaign's own message, frozen when it is created (older campaigns read their template). */
    bodyAr: text("body_ar"),
    bodyEn: text("body_en"),
    /** The opt-out line added under the message, frozen with it; null on campaigns made before 2027-01-02. */
    optOutAr: text("opt_out_ar"),
    optOutEn: text("opt_out_en"),
    attachmentPath: text("attachment_path"),
    attachmentMime: text("attachment_mime"),
    attachmentName: text("attachment_name"),
    numberId: uuid("number_id").references(() => whatsappNumber.id, { onDelete: "set null" }),
    /** "number": everyone from numberId. "owner": each customer from their responsible's number they wrote to; numberId is the fallback. */
    sendFrom: text("send_from").notNull().default("number"),
    /** Owner mode: the employees' numbers allowed to carry it (empty = any of them). */
    ownerNumbers: uuid("owner_numbers").array().notNull().default(sql`'{}'::uuid[]`),
    /** Owner mode: only customers reachable on those numbers; the others are skipped instead of using the fallback. */
    ownerOnly: boolean("owner_only").notNull().default(false),
    audience: jsonb("audience").$type<CampaignAudience>().notNull().default({}),
    schedule: jsonb("schedule").$type<CampaignSchedule>(),
    endAt: timestamp("end_at", { withTimezone: true }),
    status: text("status").notNull().default("draft"), // draft | running | paused | done | cancelled
    startAt: timestamp("start_at", { withTimezone: true }),
    nextBatchAt: timestamp("next_batch_at", { withTimezone: true }),
    total: integer("total").notNull().default(0),
    sent: integer("sent").notNull().default(0),
    skipped: integer("skipped").notNull().default(0),
    createdByUserId: text("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("campaign_status_idx").on(t.companyId, t.status, t.nextBatchAt)],
);

export const campaignRecipient = pgTable(
  "campaign_recipient",
  {
    companyId: companyId(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaign.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"), // pending | queued | skipped
    reason: text("reason"),
    messageId: uuid("message_id"),
    queuedAt: timestamp("queued_at", { withTimezone: true }),
    /** The number this customer's message went out on. */
    numberId: uuid("number_id"),
  },
  (t) => [primaryKey({ columns: [t.campaignId, t.contactId] }), index("campaign_recipient_pending_idx").on(t.campaignId, t.status), index("campaign_recipient_number_idx").on(t.numberId, t.queuedAt)],
);

/** Saved customer filters ("smart lists"): a name and the list page's query string. */
export const contactList = pgTable(
  "contact_list",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }), // null = shared with everyone
    name: text("name").notNull(),
    query: text("query").notNull(),
    /** Shown as a tab on the customers page. */
    pinned: boolean("pinned").notNull().default(true),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("contact_list_user_idx").on(t.companyId, t.userId)],
);

/** A browser/phone that agreed to receive push notifications for one user. */
export const pushSubscription = pgTable(
  "push_subscription",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    device: text("device"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("push_subscription_user_idx").on(t.companyId, t.userId), uniqueIndex("push_subscription_endpoint_user_uq").on(t.endpoint, t.userId)],
);

/** Per-user notification preferences: which kinds are pushed to the phone. */
export const notificationPref = pgTable("notification_pref", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  companyId: companyId(),
  /** "all" | "important" (assignments, mentions, complaints, disconnections) | "off" */
  push: text("push").notNull().default("all"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------------------------------------------------------------- integrations */

/** A company's API key (only its SHA-256 is stored; the key is shown once). */
export const apiKey = pgTable(
  "api_key",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    name: text("name").notNull(),
    prefix: text("prefix").notNull(),
    hash: text("hash").notNull().unique(),
    scopes: text("scopes").array().notNull().default(sql`'{}'`),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("api_key_company_idx").on(t.companyId), index("api_key_created_by_idx").on(t.createdBy)],
);

/** An outgoing webhook: events are POSTed to url, signed with its secret. */
export const webhookEndpoint = pgTable(
  "webhook_endpoint",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    name: text("name").notNull(),
    url: text("url").notNull(),
    events: text("events").array().notNull().default(sql`'{}'`),
    secretSealed: text("secret_sealed").notNull(),
    active: boolean("active").notNull().default(true),
    failures: integer("failures").notNull().default(0),
    lastStatus: integer("last_status"),
    lastAt: timestamp("last_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("webhook_endpoint_company_idx").on(t.companyId)],
);

export const webhookDelivery = pgTable(
  "webhook_delivery",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    endpointId: uuid("endpoint_id")
      .notNull()
      .references(() => webhookEndpoint.id, { onDelete: "cascade" }),
    event: text("event").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAt: timestamp("next_at", { withTimezone: true }).notNull().defaultNow(),
    responseCode: integer("response_code"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  },
  (t) => [index("webhook_delivery_due_idx").on(t.status, t.nextAt), index("webhook_delivery_endpoint_idx").on(t.endpointId, t.createdAt), index("webhook_delivery_company_idx").on(t.companyId)],
);

/** A company asking for an integration that isn't built yet (demand signal for the platform). */
export const integrationRequest = pgTable(
  "integration_request",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    key: text("key").notNull(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("integration_request_company_id_key_key").on(t.companyId, t.key), index("integration_request_user_idx").on(t.userId)],
);

/* ---------------------------------------------------------------- finance (bookkeeping) */

const money = (n: string) => numeric(n, { precision: 16, scale: 3 }).notNull().default("0");

/** Chart of accounts. kind marks the accounts the posting rules use (cash, bank, receivable, vat_in, vat_out, sales, equity). */
export const finAccount = pgTable(
  "fin_account",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    code: text("code").notNull(),
    nameAr: text("name_ar").notNull(),
    nameEn: text("name_en").notNull(),
    type: text("type").notNull(), // asset | liability | equity | income | expense
    kind: text("kind"),
    system: boolean("system").notNull().default(false),
    active: boolean("active").notNull().default(true),
  },
  (t) => [uniqueIndex("fin_account_company_id_code_key").on(t.companyId, t.code)],
);

export const finItem = pgTable(
  "fin_item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    name: text("name").notNull(),
    description: text("description"),
    unit: text("unit"),
    price: money("price"),
    taxRate: numeric("tax_rate", { precision: 5, scale: 2 }).notNull().default("5"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("fin_item_company_idx").on(t.companyId)],
);

export const finSupplier = pgTable(
  "fin_supplier",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    name: text("name").notNull(),
    trn: text("trn"),
    phone: text("phone"),
    email: text("email"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("fin_supplier_company_idx").on(t.companyId)],
);

/** A quote, invoice or credit note. Buyer and seller are snapshots taken when it is issued. */
export const finDoc = pgTable(
  "fin_doc",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    kind: text("kind").notNull(), // quote | invoice | credit_note
    number: text("number"),
    status: text("status").notNull().default("draft"),
    contactId: uuid("contact_id").references(() => contact.id, { onDelete: "set null" }),
    workItemId: uuid("work_item_id").references(() => workItem.id, { onDelete: "set null" }),
    sourceDocId: uuid("source_doc_id").references((): AnyPgColumn => finDoc.id, { onDelete: "set null" }),
    buyer: jsonb("buyer").$type<{ name?: string; phone?: string; email?: string; trn?: string; address?: string }>().notNull().default({}),
    seller: jsonb("seller").$type<Record<string, string>>().notNull().default({}),
    issueDate: date("issue_date"),
    dueDate: date("due_date"),
    validUntil: date("valid_until"),
    currency: text("currency").notNull().default("AED"),
    taxInvoice: boolean("tax_invoice").notNull().default(false),
    subtotal: money("subtotal"),
    /** Every discount together: the lines' own and the one on the whole document. */
    discountTotal: money("discount_total"),
    /** The discount on the whole document: as typed (kind and value) and what it came to. */
    discountKind: text("discount_kind").$type<"pct" | "amount">().notNull().default("pct"),
    discountValue: money("discount_value"),
    docDiscount: money("doc_discount"),
    /** Inside the company only, never printed: why, and the manager's answer when it was above the employee's cap. */
    discountReason: text("discount_reason"),
    discountState: text("discount_state").$type<"pending" | "approved" | "rejected">(),
    discountOkPct: numeric("discount_ok_pct", { precision: 7, scale: 4 }),
    discountAskedBy: text("discount_asked_by").references(() => user.id, { onDelete: "set null" }),
    discountAskedAt: timestamp("discount_asked_at", { withTimezone: true }),
    discountDecidedBy: text("discount_decided_by").references(() => user.id, { onDelete: "set null" }),
    discountDecidedAt: timestamp("discount_decided_at", { withTimezone: true }),
    discountNote: text("discount_note"),
    taxTotal: money("tax_total"),
    total: money("total"),
    paidTotal: money("paid_total"),
    notes: text("notes"),
    terms: text("terms"),
    publicToken: text("public_token").notNull().unique(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    viewedAt: timestamp("viewed_at", { withTimezone: true }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedBy: text("accepted_by"),
    /** How the customer accepted a quote or confirmed a delivery: signature | link | staff. */
    acceptedMethod: text("accepted_method"),
    /** The drawn signature (PNG data URL) when accepted by signature. */
    acceptedSignature: text("accepted_signature"),
    rejectedAt: timestamp("rejected_at", { withTimezone: true }),
    rejectReason: text("reject_reason"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    deliveryNote: text("delivery_note"),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: text("void_reason"),
    /** When the invoice passed its due date unpaid (the invoice.overdue event fires once). */
    overdueAt: timestamp("overdue_at", { withTimezone: true }),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("fin_doc_company_id_kind_number_key").on(t.companyId, t.kind, t.number),
    index("fin_doc_company_kind_idx").on(t.companyId, t.kind, t.createdAt),
    index("fin_doc_contact_idx").on(t.contactId),
    index("fin_doc_work_item_idx").on(t.workItemId),
    index("fin_doc_source_idx").on(t.sourceDocId),
    index("fin_doc_created_by_idx").on(t.createdBy),
  ],
);

export const finDocLine = pgTable(
  "fin_doc_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    docId: uuid("doc_id")
      .notNull()
      .references(() => finDoc.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    itemId: uuid("item_id").references(() => finItem.id, { onDelete: "set null" }),
    description: text("description").notNull(),
    qty: numeric("qty", { precision: 14, scale: 3 }).notNull().default("1"),
    unitPrice: money("unit_price"),
    discountPct: numeric("discount_pct", { precision: 5, scale: 2 }).notNull().default("0"),
    /** A fixed amount off the line, instead of the percentage. */
    discountAmount: money("discount_amount"),
    taxRate: numeric("tax_rate", { precision: 5, scale: 2 }).notNull().default("0"),
    net: money("net"),
    tax: money("tax"),
    /** On a delivery note: the invoice line it delivers. */
    sourceLineId: uuid("source_line_id"),
  },
  (t) => [index("fin_doc_line_source_idx").on(t.sourceLineId), index("fin_doc_line_doc_idx").on(t.docId, t.position), index("fin_doc_line_item_idx").on(t.itemId), index("fin_doc_line_company_idx").on(t.companyId)],
);

/** What was sent about a document by hand: its link, or a payment reminder, with the exact words. */
export const finSent = pgTable(
  "fin_sent",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    docId: uuid("doc_id")
      .notNull()
      .references(() => finDoc.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"document" | "reminder">().notNull(),
    channel: text("channel").$type<"whatsapp" | "email">().notNull(),
    sentTo: text("sent_to").notNull(),
    body: text("body").notNull(),
    sentBy: text("sent_by").references(() => user.id, { onDelete: "set null" }),
    sentByName: text("sent_by_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("fin_sent_company_idx").on(t.companyId), index("fin_sent_doc_idx").on(t.docId, t.createdAt), index("fin_sent_sent_by_idx").on(t.sentBy)],
);

export const finPayment = pgTable(
  "fin_payment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    docId: uuid("doc_id")
      .notNull()
      .references(() => finDoc.id, { onDelete: "restrict" }),
    amount: numeric("amount", { precision: 16, scale: 3 }).notNull(),
    date: date("date").notNull(),
    method: text("method").notNull(),
    reference: text("reference"),
    accountId: uuid("account_id")
      .notNull()
      .references(() => finAccount.id, { onDelete: "restrict" }),
    note: text("note"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: text("void_reason"),
    /** Receipt number RC-YYYY-NNNN, given when the payment is recorded. */
    number: text("number"),
    publicToken: text("public_token").notNull(),
  },
  (t) => [uniqueIndex("fin_payment_token_uq").on(t.publicToken), uniqueIndex("fin_payment_number_uq").on(t.companyId, t.number), index("fin_payment_doc_idx").on(t.docId), index("fin_payment_company_idx").on(t.companyId, t.date), index("fin_payment_account_idx").on(t.accountId), index("fin_payment_created_by_idx").on(t.createdBy)],
);

export const finExpense = pgTable(
  "fin_expense",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    date: date("date").notNull(),
    supplierId: uuid("supplier_id").references(() => finSupplier.id, { onDelete: "set null" }),
    supplierName: text("supplier_name"),
    supplierTrn: text("supplier_trn"),
    accountId: uuid("account_id")
      .notNull()
      .references(() => finAccount.id, { onDelete: "restrict" }),
    paidFromAccountId: uuid("paid_from_account_id")
      .notNull()
      .references(() => finAccount.id, { onDelete: "restrict" }),
    net: numeric("net", { precision: 16, scale: 3 }).notNull(),
    tax: money("tax"),
    total: numeric("total", { precision: 16, scale: 3 }).notNull(),
    currency: text("currency").notNull().default("AED"),
    reference: text("reference"),
    attachmentPath: text("attachment_path"),
    attachmentMime: text("attachment_mime"),
    attachmentName: text("attachment_name"),
    note: text("note"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: text("void_reason"),
    /** The invoice (job) this cost was spent for: its profit = revenue − tied costs. */
    docId: uuid("doc_id"),
  },
  (t) => [
    index("fin_expense_company_idx").on(t.companyId, t.date),
    index("fin_expense_supplier_idx").on(t.supplierId),
    index("fin_expense_account_idx").on(t.accountId),
    index("fin_expense_paid_from_idx").on(t.paidFromAccountId),
    index("fin_expense_created_by_idx").on(t.createdBy),
  ],
);

export const finCounter = pgTable(
  "fin_counter",
  { companyId: companyId(), kind: text("kind").notNull(), next: integer("next").notNull().default(1) },
  (t) => [primaryKey({ columns: [t.companyId, t.kind] })],
);

export const finJournal = pgTable(
  "fin_journal",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    date: date("date").notNull(),
    source: text("source").notNull(),
    sourceId: uuid("source_id"),
    memo: text("memo"),
    /** The currency its lines are in; never added to another currency's. */
    currency: text("currency").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("fin_journal_company_idx").on(t.companyId, t.date), index("fin_journal_source_idx").on(t.source, t.sourceId)],
);

export const finJournalLine = pgTable(
  "fin_journal_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    journalId: uuid("journal_id")
      .notNull()
      .references(() => finJournal.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => finAccount.id, { onDelete: "restrict" }),
    debit: money("debit"),
    credit: money("credit"),
  },
  (t) => [index("fin_journal_line_journal_idx").on(t.journalId), index("fin_journal_line_account_idx").on(t.accountId), index("fin_journal_line_company_idx").on(t.companyId)],
);

/** Automation v2: a flow is a draft plus published versions (see lib/flows). */
export const flow = pgTable(
  "flow",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    name: text("name").notNull(),
    active: boolean("active").notNull().default(false),
    draft: jsonb("draft").$type<FlowDef>().notNull(),
    versionId: uuid("version_id").references((): AnyPgColumn => flowVersion.id, { onDelete: "set null" }),
    /** Copied from the published version, so events and schedules are found by index. */
    triggerKind: text("trigger_kind"),
    triggerEvent: text("trigger_event"),
    nextRunAt: timestamp("next_run_at", { withTimezone: true }),
    /** Date triggers: the last local day already processed. */
    slotDay: date("slot_day"),
    runs: integer("runs").notNull().default(0),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    /** Set when the system switched the flow off by itself (e.g. a loop). */
    pausedReason: text("paused_reason"),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("flow_event_idx").on(t.companyId, t.active, t.triggerEvent), index("flow_version_id_idx").on(t.versionId), index("flow_created_by_idx").on(t.createdBy)],
);

export const flowVersion = pgTable(
  "flow_version",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    flowId: uuid("flow_id").notNull().references((): AnyPgColumn => flow.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    definition: jsonb("definition").$type<FlowDef>().notNull(),
    publishedBy: text("published_by").references(() => user.id, { onDelete: "set null" }),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("flow_version_flow_id_version_key").on(t.flowId, t.version), index("flow_version_company_idx").on(t.companyId), index("flow_version_published_by_idx").on(t.publishedBy)],
);

/** One journey through a flow. It keeps its version and place, so it survives restarts and later edits. */
export const flowRun = pgTable(
  "flow_run",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    flowId: uuid("flow_id").notNull().references(() => flow.id, { onDelete: "cascade" }),
    versionId: uuid("version_id").notNull().references(() => flowVersion.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").references(() => contact.id, { onDelete: "cascade" }),
    startedBy: text("started_by").notNull(),
    /** One run per flow and cause: the same event, date or request never starts it twice. */
    dedupeKey: text("dedupe_key").notNull(),
    refs: jsonb("refs").$type<FlowRefs>().notNull().default({}),
    outputs: jsonb("outputs").$type<Record<string, Record<string, unknown>>>().notNull().default({}),
    cursor: jsonb("cursor").$type<FlowCursor>().notNull().default([0]),
    depth: integer("depth").notNull().default(0),
    /** queued | waiting | done | skipped | failed | cancelled */
    status: text("status").notNull().default("queued"),
    wakeAt: timestamp("wake_at", { withTimezone: true }).notNull().defaultNow(),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("flow_run_flow_id_dedupe_key_key").on(t.flowId, t.dedupeKey), index("flow_run_flow_idx").on(t.flowId, t.createdAt), index("flow_run_company_idx").on(t.companyId, t.createdAt), index("flow_run_version_idx").on(t.versionId), index("flow_run_contact_idx").on(t.contactId)],
);

export const flowStepLog = pgTable(
  "flow_step_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: companyId(),
    runId: uuid("run_id").notNull().references(() => flowRun.id, { onDelete: "cascade" }),
    stepId: text("step_id").notNull(),
    type: text("type").notNull(),
    /** done | skipped | failed */
    status: text("status").notNull(),
    note: text("note"),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("flow_step_log_run_idx").on(t.runId, t.at), index("flow_step_log_company_idx").on(t.companyId)],
);

/* ---------- Platform API (lib/platform-api): keys and events of the platform itself, outside every company ---------- */

export const platformApiKey = pgTable("platform_api_key", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  prefix: text("prefix").notNull(),
  hash: text("hash").notNull().unique(),
  scopes: text("scopes").array().notNull().default([]),
  allowedIps: text("allowed_ips").array().notNull().default([]),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  lastIp: text("last_ip"),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

export const platformApiLog = pgTable("platform_api_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  keyId: uuid("key_id").references(() => platformApiKey.id, { onDelete: "cascade" }),
  method: text("method").notNull(),
  path: text("path").notNull(),
  status: integer("status").notNull(),
  error: text("error"),
  ip: text("ip"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});

export const platformWebhook = pgTable("platform_webhook", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  url: text("url").notNull(),
  events: text("events").array().notNull().default([]),
  secretSealed: text("secret_sealed").notNull(),
  active: boolean("active").notNull().default(true),
  failures: integer("failures").notNull().default(0),
  lastStatus: integer("last_status"),
  lastAt: timestamp("last_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const platformWebhookDelivery = pgTable("platform_webhook_delivery", {
  id: uuid("id").primaryKey().defaultRandom(),
  webhookId: uuid("webhook_id")
    .notNull()
    .references(() => platformWebhook.id, { onDelete: "cascade" }),
  event: text("event").notNull(),
  payload: jsonb("payload").notNull(),
  status: text("status").notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  nextAt: timestamp("next_at", { withTimezone: true }).notNull().defaultNow(),
  responseCode: integer("response_code"),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
});
