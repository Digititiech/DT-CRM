"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Refreshes the page every few seconds while an import runs. */
export function Refresher({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [active, router]);
  return null;
}
