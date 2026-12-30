import { personLeft } from "@/lib/meta/signed-request";

/** Meta: a person removed our app from their account. Their links stop at once. */
export async function POST(req: Request) {
  return (await personLeft(req, "deauthorized")) ? Response.json({ ok: true }) : new Response("bad signature", { status: 401 });
}
