import type { MetadataRoute } from "next";

/** Installable web app for phones (Arabic first). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DT-CRM",
    short_name: "DT-CRM",
    description: "إدارة العملاء والمحادثات",
    start_url: "/",
    scope: "/",
    display: "standalone",
    dir: "rtl",
    lang: "ar",
    background_color: "#ffffff",
    theme_color: "#0f766e",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
