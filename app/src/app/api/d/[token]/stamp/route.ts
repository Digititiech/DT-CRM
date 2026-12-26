import { docByToken } from "@/lib/finance/service";
import { serveImage } from "@/lib/finance/assets";

/** The company stamp shown on a document's public page and print. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const r = await docByToken((await params).token, undefined, false).catch(() => null);
  return serveImage(r?.design.showStamp ? r.design.stamp : null);
}
