/**
 * Provider-neutral WhatsApp interface. The CRM talks to WhatsApp only through
 * this module; GOWA is one adapter (see gowa.ts). Phones are digits only, with
 * country code, no "+" (e.g. "971501234567").
 */

export type MediaKind = "image" | "video" | "audio" | "document";

export interface DeviceStatus {
  connected: boolean;
  loggedIn: boolean;
  phone?: string;
}

export interface OutgoingMedia {
  kind: MediaKind;
  data: Buffer;
  filename: string;
  mime: string;
  caption?: string;
  /** Audio only: a recorded voice note, not a sound file. */
  voice?: boolean;
}

/** Reply to a WhatsApp message (its provider id) and/or mark as forwarded. */
export type SendOptions = { replyToExternalId?: string | null; forwarded?: boolean };

export interface MessagingProvider {
  createDevice(deviceId: string, webhook: { url: string; secret: string }): Promise<void>;
  deleteDevice(deviceId: string): Promise<void>;
  /** QR image URL (served by the provider) and how long it is valid. */
  getLoginQr(deviceId: string): Promise<{ qrImage: Buffer; validForSeconds: number }>;
  getStatus(deviceId: string): Promise<DeviceStatus>;
  logout(deviceId: string): Promise<void>;
  sendText(deviceId: string, toPhone: string, text: string, opts?: SendOptions): Promise<{ externalId: string | null }>;
  sendMedia(deviceId: string, toPhone: string, media: OutgoingMedia, opts?: SendOptions): Promise<{ externalId: string | null }>;
  /** Linked devices and the phone each is signed in with (to map events that don't name the device). */
  listDevices(): Promise<{ deviceId: string; phone: string | null }[]>;
  /** Chats the provider has stored for this number (newest first), for history sync. */
  listChats(deviceId: string, offset: number, limit: number): Promise<{ chats: StoredChat[]; total: number }>;
  /** Stored messages of one chat. */
  listChatMessages(deviceId: string, chatJid: string, offset: number, limit: number): Promise<{ messages: StoredMessage[]; total: number }>;
  /** Delete a message we sent for everyone in the chat (optional: not every provider can). */
  revokeMessage?(deviceId: string, toPhone: string, externalId: string): Promise<void>;
  /** Tell WhatsApp a customer's message was read: they see the blue ticks (optional: not every provider can). */
  markRead?(deviceId: string, chat: string, externalId: string): Promise<void>;
  /** WhatsApp groups (optional: not every provider can). Group ids are full JIDs (…@g.us). */
  listGroups?(deviceId: string): Promise<GroupInfo[]>;
  groupInfo?(deviceId: string, groupJid: string): Promise<GroupInfo | null>;
  groupParticipants?(deviceId: string, groupJid: string, action: "add" | "remove" | "promote" | "demote", phones: string[]): Promise<void>;
  groupRename?(deviceId: string, groupJid: string, name: string): Promise<void>;
  groupLeave?(deviceId: string, groupJid: string): Promise<void>;
  groupInviteLink?(deviceId: string, groupJid: string, reset?: boolean): Promise<string | null>;
  groupCreate?(deviceId: string, title: string, phones: string[]): Promise<string | null>;
  /** Fetch a media file referenced by an inbound event. */
  fetchMedia(ref: string): Promise<{ data: Buffer; mime: string }>;
}

export type GroupMember = { phone: string | null; jid: string; name: string | null; admin: boolean; superAdmin: boolean };
export type GroupInfo = { jid: string; name: string; members: GroupMember[]; count: number };
export type StoredChat = { jid: string; name: string | null; lastMessageAt: Date | null };
export type StoredMessage = { id: string; senderJid: string | null; fromMe: boolean; at: Date; body: string | null; media: { kind: MediaKind; ref: string; filename?: string } | null };

/** Normalised inbound events. */
export type InboundEvent =
  | {
      type: "message";
      deviceId: string | null; // our device slot id when the provider reports it
      devicePhone: string | null; // the receiving number
      externalId: string;
      contactPhone: string | null; // the other party; null when WhatsApp only gave a private id (LID)
      contactLid?: string | null; // the other party's LID (digits before @lid), when known
      contactName: string | null;
      fromMe: boolean; // sent from the phone itself
      at: Date;
      body: string | null;
      media: { kind: MediaKind; ref: string; filename?: string } | null;
      /** Set for a WhatsApp group message: contactPhone holds the group id (…@g.us). */
      group?: { jid: string } | null;
      senderPhone?: string | null;
      senderName?: string | null;
    }
  | { type: "ack"; deviceId: string | null; devicePhone: string | null; externalIds: string[]; status: "delivered" | "read"; at?: Date }
  | { type: "logged_out"; deviceId: string | null; devicePhone: string | null; reason: string }
  | { type: "ignored"; reason: string };

export class WebhookSignatureError extends Error {}
