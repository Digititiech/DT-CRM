"use client";
import { useRouter } from "next/navigation";

/** A table row that opens `href` when clicked anywhere, except on its own links, buttons and boxes. */
export function ClickRow({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <tr
      className={`cursor-pointer ${className ?? ""}`}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a,button,input,select,summary,label")) return;
        router.push(href, { scroll: false });
      }}
    >
      {children}
    </tr>
  );
}
