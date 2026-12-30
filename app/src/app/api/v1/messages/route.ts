import { api, body, findContact, ApiError } from "@/lib/integrations/api";
import { queueTextToContact } from "@/lib/automation/engine";
import { sendableId, templateText } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";

/**
 * { contact_id | phone, text }: queues a WhatsApp text to an existing customer, sent like
 * automated messages (working hours, spaced out). Customers who asked not to be contacted are refused.
 */
export const POST = api("messages:send", async ({ tx, companyId }, req) => {
  const b = await body(req);
  const c = await findContact(tx, b);
  const text = typeof b.template_id === "string" ? await templateText(tx, b.template_id, c.id) : typeof b.text === "string" ? b.text.trim() : "";
  if (!text || text.length > 4000) throw new ApiError(422, "invalid", "text (up to 4000 characters) or template_id is required");
  const from = b.from === undefined || b.from === null ? "chat" : b.from;
  if (typeof from !== "string" || !(from === "chat" || from === "owner" || (await sendableId(tx, from)))) throw new ApiError(422, "unknown_number", 'from must be "chat", "owner" or the id of a linked WhatsApp number (GET /numbers)');
  const r = await queueTextToContact(tx, companyId, c.id, text, new Date(), { origin: "api", from });
  return { message_id: r.messageId, status: "scheduled", scheduled_at: r.scheduledAt };
});
