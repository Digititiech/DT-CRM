import { redirect } from "next/navigation";
import { actorOf } from "@/lib/auth";
import { requireFeature } from "@/lib/guard";
import { chatForContact } from "@/lib/inbox/start";

/** Opens the customer's chat from anywhere (board card, card panel, customer page). */
export async function GET(_req: Request, { params }: { params: Promise<{ contactId: string }> }) {
  const user = await requireFeature("inbox");
  const { contactId } = await params;
  const id = await chatForContact(actorOf(user), contactId);
  redirect(id ? `/inbox/${id}` : `/contacts/${contactId}?nochat=1`);
}
