import { receiptByToken } from "@/lib/finance/service";
import { serveImage } from "@/lib/finance/assets";

/** The company stamp on a receipt. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const r = await receiptByToken((await params).token).catch(() => null);
  return serveImage(r?.design.showStamp ? r.design.stamp : null);
}
