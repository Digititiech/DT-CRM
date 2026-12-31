"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";
import { tabBar, tabItem } from "@/lib/ui/tab-bar";

export type SettingsTab = { id: string; title: string; sub: string; icon: IconName; dot?: "ok" | "warn" | "danger" };

/**
 * A settings page's sections as one bar on top of it (owner, 2026-12-31: never a second list beside
 * the settings menu), one panel at a time. All panels stay mounted (hidden ones keep their inputs, so a
 * form spanning tabs still sends everything). The open tab is kept in the address (?tab=), and
 * an old #section link opens its tab.
 */
export function SettingsTabs({ tabs, label, children }: { tabs: SettingsTab[]; label: string; children: Record<string, ReactNode> }) {
  const sp = useSearchParams();
  const fromUrl = sp.get("tab");
  // The open tab IS the address (?tab=): the menu, back/forward and a click all change it.
  const tab = fromUrl && tabs.some((x) => x.id === fromUrl) ? fromUrl : tabs[0]?.id;
  // An old #section link opens its tab once.
  useEffect(() => {
    const h = window.location.hash.slice(1);
    if (h && tabs.some((x) => x.id === h)) open(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function open(id: string) {
    const u = new URL(window.location.href);
    u.searchParams.set("tab", id);
    u.hash = "";
    window.history.replaceState(null, "", u);
  }
  // On a phone the open tab may be further along the bar.
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bar.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [tab]);
  const cur = tabs.find((x) => x.id === tab) ?? tabs[0];
  return (
    <div className="flex flex-col gap-4">
      <div ref={bar} aria-label={label} role="tablist" className={tabBar}>
        {tabs.map((k) => (
          <button
            key={k.id}
            type="button"
            role="tab"
            id={`tab-${k.id}`}
            aria-selected={tab === k.id}
            aria-controls={`panel-${k.id}`}
            title={k.sub}
            onClick={() => open(k.id)}
            className={tabItem(tab === k.id)}
          >
            <Icon name={k.icon} size={17} className="shrink-0" />
            {k.title}
            {k.dot && <span className={`h-2 w-2 shrink-0 rounded-full ${k.dot === "ok" ? "bg-ok" : k.dot === "warn" ? "bg-warn" : "bg-danger"}`} />}
          </button>
        ))}
      </div>
      <div className="min-w-0">
        {tabs.map((k) => (
          <div key={k.id} id={`panel-${k.id}`} role="tabpanel" aria-labelledby={`tab-${k.id}`} hidden={k.id !== cur?.id}>
            {children[k.id]}
          </div>
        ))}
      </div>
    </div>
  );
}
