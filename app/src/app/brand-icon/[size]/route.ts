import { brandIcon, png } from "@/lib/brand/images";

export const dynamic = "force-dynamic";
const SIZES = [48, 96, 180, 192, 512];

export async function GET(_: Request, { params }: { params: Promise<{ size: string }> }) {
  const n = Number((await params).size.replace(/\.png$/, ""));
  return SIZES.includes(n) ? png(await brandIcon(n)) : new Response("not found", { status: 404 });
}
