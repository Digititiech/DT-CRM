import { redirect } from "next/navigation";
import { needsSetup } from "@/lib/setup";

export const dynamic = "force-dynamic";

/** On a fresh server, send the first visitor to the one-time setup page. */
export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  if (await needsSetup()) redirect("/setup");
  return children;
}
