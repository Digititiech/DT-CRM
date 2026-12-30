"use client";
import { useEffect } from "react";

/**
 * A phone's keyboard covers the bottom of the page without making it shorter, and the send button with it.
 * This keeps the part really in sight in --vvh and --vvt, for screens pinned to the whole height (a chat, the chat drawer).
 */
export function VisibleHeight() {
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const root = document.documentElement.style;
    const set = () => {
      // Zoomed in by hand: the page stays as it is.
      if (v.scale > 1.05) return;
      root.setProperty("--vvh", `${Math.round(v.height)}px`);
      root.setProperty("--vvt", `${Math.max(0, Math.round(v.offsetTop))}px`);
    };
    set();
    v.addEventListener("resize", set);
    v.addEventListener("scroll", set);
    return () => {
      v.removeEventListener("resize", set);
      v.removeEventListener("scroll", set);
      root.removeProperty("--vvh");
      root.removeProperty("--vvt");
    };
  }, []);
  return null;
}
