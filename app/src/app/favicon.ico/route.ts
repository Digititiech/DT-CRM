import { brandIcon, png } from "@/lib/brand/images";

export const dynamic = "force-dynamic";
/** Browsers and search engines ask for this address by themselves. */
export const GET = async () => png(await brandIcon(48));
