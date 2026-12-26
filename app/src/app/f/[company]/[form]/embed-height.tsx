"use client";
import { useEffect } from "react";

/** In embed mode: tells the host website how tall the form is, so its frame fits without scrolling. */
export function EmbedHeight({ form }: { form: string }) {
  useEffect(() => {
    if (window.parent === window) return;
    // The form's own height (not the frame's), so the frame can shrink as well as grow.
    const main = document.querySelector("main");
    if (!main) return;
    const send = () => window.parent.postMessage({ type: "dtcrm-form-height", form, height: main.getBoundingClientRect().height + 4 }, "*");
    const ro = new ResizeObserver(send);
    ro.observe(main);
    send();
    return () => ro.disconnect();
  }, [form]);
  return null;
}
