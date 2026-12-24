"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Re-renders server data when the inbox stream reports a change the user can see. */
export function LiveRefresh() {
  const router = useRouter();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const es = new EventSource("/api/inbox/stream");
    es.addEventListener("typing", (e) => {
      try {
        window.dispatchEvent(new CustomEvent("dtcrm:typing", { detail: JSON.parse((e as MessageEvent).data) }));
      } catch {}
    });
    es.addEventListener("change", () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 250);
    });
    return () => {
      clearTimeout(timer);
      es.close();
    };
  }, [router]);
  return null;
}
