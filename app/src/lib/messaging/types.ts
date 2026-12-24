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
  sendMedia(deviceId: string, toPhone: string, media: OutgoingMedia): Promise<{ externalId: string | null }>;
  /** Fetch a media file referenced by an inbound event. */
  fetchMedia(ref: string): Promise<{ data: Buffer; mime: string }>;
}

/** Normalised inbound events. */
export type InboundEvent =
  | {
      type: "message";
      deviceId: string | null; // our device slot id when the provider reports it
      devicePhone: string | null; // the receiving number
      externalId: string;
      contactPhone: string; // the other party
      contactName: string | null;
      fromMe: boolean; // sent from the phone itself
      at: Date;
      body: string | null;
      media: { kind: MediaKind; ref: string; filename?: string } | null;
    }
  | { type: "ack"; deviceId: string | null; devicePhone: string | null; externalIds: string[]; status: "delivered" | "read" }
  | { type: "logged_out"; deviceId: string | null; devicePhone: string | null; reason: string }
  | { type: "ignored"; reason: string };

export class WebhookSignatureError extends Error {}
