/** Automation triggers (no imports, so client components can use it). */
export const TRIGGERS = [
  "contact.created",
  "message.received",
  "form.submitted",
  "item.created",
  "item.stage_changed",
  "item.status_changed",
  "item.assigned",
  "contact.owner_assigned",
  "quote.accepted",
  "delivery.confirmed",
  "invoice.paid",
] as const;
export type Trigger = (typeof TRIGGERS)[number];
