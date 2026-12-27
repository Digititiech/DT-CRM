import { redirect } from "next/navigation";
import { actorOf } from "@/lib/auth";
import { requireFeature } from "@/lib/guard";
import { chatForContact } from "@/lib/inbox/start";

/**
 * Opens the customer's chat from anywhere (board card, card panel, customer page).
 * ?embed=1: inside the side drawer (/chat/<id>), without leaving the page.
 */
export async function GET(req: Request, { params }: { params: Promise<{ contactId: string }> }) {
  const user = await requireFeature("inbox");
  const { contactId } = await params;
  const embed = new URL(req.url).searchParams.get("embed") === "1";
  const id = await chatForContact(actorOf(user), contactId);
  if (embed) redirect(id ? `/chat/${id}` : "/chat/none");
  redirect(id ? `/inbox/${id}` : `/contacts/${contactId}?nochat=1`);
}
