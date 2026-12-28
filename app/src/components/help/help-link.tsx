"use client";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons";

/** Opens the article about the page you are on, in a new tab so the work stays where it is. */
export function HelpLink({ label, className, icon = true, text = false }: { label: string; className?: string; icon?: boolean; text?: boolean }) {
  const path = usePathname();
  return (
    <a href={`/help?from=${encodeURIComponent(path)}`} target="_blank" rel="noopener" aria-label={text ? undefined : label} title={text ? undefined : label} className={className}>
      {icon && <Icon name="help" size={20} />}
      {text && label}
    </a>
  );
}
