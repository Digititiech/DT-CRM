import {
  pgTable,
  pgEnum,
  text,
  timestamp,
  boolean,
  uuid,
  jsonb,
  integer,
  bigserial,
  primaryKey,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

/* ---------- Auth (Better Auth tables) ---------- */

export const roleEnum = pgEnum("role", ["admin", "manager", "agent"]);

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: roleEnum("role").notNull().default("agent"),
  locale: text("locale").notNull().default("ar"),
  phone: text("phone"), // the user's own WhatsApp number, for alerts
  active: boolean("active").notNull().default(true),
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

/* ---------- Settings ---------- */

export const setting = pgTable("setting", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- WhatsApp numbers ---------- */

export const numberTypeEnum = pgEnum("number_type", ["sales", "customer_service", "promotion"]);

export const whatsappNumber = pgTable("whatsapp_number", {
  id: uuid("id").primaryKey().defaultRandom(),
  phone: text("phone").notNull().unique(), // E.164 without +
  label: text("label").notNull(),
  type: numberTypeEnum("type").notNull(),
  ownerUserId: text("owner_user_id").references(() => user.id),
  deviceId: text("device_id").unique(), // GOWA device id
  status: text("status").notNull().default("disconnected"),
  lastStatusAt: timestamp("last_status_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Users who answer conversations on a number (e.g. customer-service agents). */
export const numberHandler = pgTable(
  "number_handler",
  {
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
    phone: text("phone").notNull().unique(), // E.164 without +
    name: text("name"),
    email: text("email"),
    locale: text("locale"),
    source: text("source"),
    ownerUserId: text("owner_user_id").references(() => user.id),
    custom: jsonb("custom").notNull().default({}),
    externalId: text("external_id").unique(), // GoHighLevel id after import
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("contact_owner_idx").on(t.ownerUserId)],
);

export const contactFollower = pgTable(
  "contact_follower",
  {
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.contactId, t.userId] }), index("follower_user_idx").on(t.userId)],
);

export const tag = pgTable("tag", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
});

export const contactTag = pgTable(
  "contact_tag",
  {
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
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    numberId: uuid("number_id")
      .notNull()
      .references(() => whatsappNumber.id),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
    unreadCount: integer("unread_count").notNull().default(0),
  },
  (t) => [uniqueIndex("conversation_contact_number_uq").on(t.contactId, t.numberId)],
);

export const directionEnum = pgEnum("direction", ["in", "out"]);

export const message = pgTable(
  "message",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    externalId: text("external_id").unique(), // WhatsApp message id
    direction: directionEnum("direction").notNull(),
    kind: text("kind").notNull().default("text"), // text|image|video|audio|document|location|note
    body: text("body"),
    mediaPath: text("media_path"),
    mediaMime: text("media_mime"),
    status: text("status").notNull().default("received"),
    sentByUserId: text("sent_by_user_id").references(() => user.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("message_conversation_idx").on(t.conversationId, t.createdAt)],
);

/* ---------- Work items (tickets) ---------- */

export const workItemType = pgTable("work_item_type", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull().unique(),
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
});

export const workItemStatusEnum = pgEnum("work_item_status", ["open", "won", "lost", "abandoned"]);

export const workItem = pgTable(
  "work_item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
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
    assigneeUserId: text("assignee_user_id").references(() => user.id),
    data: jsonb("data").notNull().default({}),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
    externalId: text("external_id").unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("work_item_board_idx").on(t.typeId, t.archivedAt, t.stage),
    index("work_item_assignee_idx").on(t.assigneeUserId),
    index("work_item_contact_idx").on(t.contactId),
  ],
);

export const workItemWatcher = pgTable(
  "work_item_watcher",
  {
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
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    link: text("link"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notification_user_idx").on(t.userId, t.readAt)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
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
    source: text("source").notNull(), // "ghl"
    kind: text("kind").notNull(), // user | contact | opportunity | field
    externalId: text("external_id").notNull(),
    internalId: text("internal_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.source, t.kind, t.externalId] })],
);
