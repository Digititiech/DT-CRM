import { receiptByToken } from "@/lib/finance/service";
import { serveImage } from "@/lib/finance/assets";

/** The seller logo on a receipt (frozen on its invoice). */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const r = await receiptByToken((await params).token).catch(() => null);
  return serveImage((r?.doc.seller as Record<string, string> | undefined)?.logo);
}
