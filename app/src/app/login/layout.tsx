import { redirect } from "next/navigation";
import { needsSetup } from "@/lib/setup";
import { getPlatformConfig } from "@/lib/platform/config";
import { BrandProvider } from "@/components/brand/brand-context";
import { PlatformFooter } from "@/components/brand/brand";

export const dynamic = "force-dynamic";

/** On a fresh server, send the first visitor to the one-time setup page. Brand, support and legal links come from Platform → Settings. */
export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  if (await needsSetup()) redirect("/setup");
  const cfg = await getPlatformConfig().catch(() => null);
  return (
    <BrandProvider value={{ name: cfg?.general.name ?? "DT-CRM", logo: cfg?.brand.logo ?? null }}>
      {children}
      <PlatformFooter className="fixed inset-x-0 bottom-0 bg-white/90" />
    </BrandProvider>
  );
}
