import { api, body, findContact, ApiError } from "@/lib/integrations/api";
import { queueTextToContact } from "@/lib/automation/engine";

export const dynamic = "force-dynamic";

/**
 * { contact_id | phone, text }: queues a WhatsApp text to an existing customer, sent like
 * automated messages (working hours, spaced out). Customers who asked not to be contacted are refused.
 */
export const POST = api("messages:send", async ({ tx, companyId }, req) => {
  const b = await body(req);
  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (!text || text.length > 4000) throw new ApiError(422, "invalid", "text is required (up to 4000 characters)");
  const c = await findContact(tx, b);
  const r = await queueTextToContact(tx, companyId, c.id, text, new Date(), { origin: "api" });
  return { message_id: r.messageId, status: "scheduled", scheduled_at: r.scheduledAt };
});
