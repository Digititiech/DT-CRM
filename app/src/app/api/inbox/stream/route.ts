import { Client } from "pg";
import { eq } from "drizzle-orm";
import { actorOf, getSessionUser } from "@/lib/auth";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";

export const dynamic = "force-dynamic";

/**
 * Server-Sent Events. Postgres NOTIFY says a conversation changed; we forward
 * only an opaque "change" event, and only if this user can see it (RLS check).
 * The browser then re-fetches through normal, scoped server rendering.
 */
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return new Response("unauthorized", { status: 401 });
  const actor = actorOf(user);
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  await client.query("LISTEN inbox");

  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (chunk: string) => controller.enqueue(enc.encode(chunk));
      send(": connected\n\n");
      client.on("notification", async (n) => {
        try {
          const { conversationId, typing } = JSON.parse(n.payload ?? "{}") as { conversationId?: string; typing?: { userId: string; name: string } };
          if (!conversationId) return;
          if (typing && typing.userId === user.id) return;
          const visible = await withActor(actor, (tx) =>
            tx.select({ id: s.conversation.id }).from(s.conversation).where(eq(s.conversation.id, conversationId)),
          );
          if (!visible.length) return;
          if (typing) send(`event: typing\ndata: ${JSON.stringify({ conversationId, name: typing.name })}\n\n`);
          else send(`event: change\ndata: ${conversationId}\n\n`);
        } catch {
          /* ignore malformed notifications */
        }
      });
      const ping = setInterval(() => send(": ping\n\n"), 25000);
      const close = () => {
        clearInterval(ping);
        client.end().catch(() => {});
        try {
          controller.close();
        } catch {}
      };
      req.signal.addEventListener("abort", close);
      client.on("error", close);
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" },
  });
}
