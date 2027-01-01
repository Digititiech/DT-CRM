"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Reads the page again every few seconds while it is on screen. */
export function RefreshEvery({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === "visible" && router.refresh(), seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}
