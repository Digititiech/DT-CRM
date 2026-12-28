import { indexNowKey } from "@/lib/seo-urls";

export const dynamic = "force-dynamic";
/** /<key>.txt (next.config rewrites): how IndexNow checks that a request came from this site. */
export async function GET(_: Request, { params }: { params: Promise<{ key: string }> }) {
  return (await params).key === indexNowKey() ? new Response(indexNowKey(), { headers: { "content-type": "text/plain" } }) : new Response("not found", { status: 404 });
}
