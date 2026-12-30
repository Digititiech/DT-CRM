/**
 * What a channel is (whatsapp_number.type). The two WhatsApp kinds are never mixed and never called plain
 * "WhatsApp" (docs/meta-integration-builder-spec.md §2): QR numbers go through GOWA; the official one through Meta.
 * No imports: client components use it.
 */
export const QR_TYPES = ["sales", "customer_service", "promotion"] as const;
export const META_TYPES = ["instagram", "messenger", "whatsapp_meta"] as const;
export type Channel = "whatsapp_qr" | "whatsapp_meta" | "instagram" | "messenger" | "email";

export const channelOf = (type: string): Channel => ((QR_TYPES as readonly string[]).includes(type) ? "whatsapp_qr" : (type as Channel));
