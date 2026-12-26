"use client";
import { useEffect, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Icon, type IconName } from "@/components/icons";

export type SettingsTab = { id: string; title: string; sub: string; icon: IconName; dot?: "ok" | "warn" | "danger" };

/**
 * Settings sections as tabs, in the platform settings' style: a list of tabs (icon, title, one
 * line) beside one panel at a time. All panels stay mounted (hidden ones keep their inputs, so a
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
  const cur = tabs.find((x) => x.id === tab) ?? tabs[0];
  return (
    <div className="grid gap-5 md:grid-cols-[230px_minmax(0,1fr)]">
      <nav aria-label={label} role="tablist" aria-orientation="vertical" className="flex gap-1 overflow-x-auto md:flex-col">
        {tabs.map((k) => (
          <button
            key={k.id}
            type="button"
            role="tab"
            id={`tab-${k.id}`}
            aria-selected={tab === k.id}
            aria-controls={`panel-${k.id}`}
            onClick={() => open(k.id)}
            className={`flex shrink-0 items-start gap-3 rounded-[12px] px-3 py-2.5 text-start text-sm ${tab === k.id ? "bg-surface font-semibold shadow-[0_0_0_1px_var(--line)]" : "text-muted hover:bg-surface/60 hover:text-foreground"}`}
          >
            <Icon name={k.icon} size={18} className="mt-0.5 shrink-0" />
            <span className="flex flex-col">
              <span>{k.title}</span>
              <span className="hidden text-xs font-normal text-subtle md:block">{k.sub}</span>
            </span>
            {k.dot && <span className={`ms-auto mt-1.5 h-2 w-2 shrink-0 rounded-full ${k.dot === "ok" ? "bg-ok" : k.dot === "warn" ? "bg-warn" : "bg-danger"}`} />}
          </button>
        ))}
      </nav>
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
