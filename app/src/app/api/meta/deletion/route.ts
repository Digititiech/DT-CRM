import { publicBase } from "@/lib/public-url";
import { personLeft, recordDeletion } from "@/lib/meta/signed-request";

/** Meta: a person asked that their data be deleted. Done at once; the answer is the page where they can check. */
export async function POST(req: Request) {
  const r = await personLeft(req, "deletion_request");
  if (!r) return new Response("bad signature", { status: 401 });
  const code = await recordDeletion(r.userId, r.removed);
  return Response.json({ url: `${publicBase(req)}/legal/data-deletion?code=${code}`, confirmation_code: code });
}
