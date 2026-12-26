"use client";
import { createContext, useContext } from "react";

type Brand = { name: string; logo: string | null };
const Ctx = createContext<Brand>({ name: "DT-CRM", logo: null });

/** Gives client pages (sign-in, password) the platform's name and logo. */
export function BrandProvider({ value, children }: { value: Brand; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function ClientBrandMark({ size = 44 }: { size?: number }) {
  const b = useContext(Ctx);
  return (
    <div className="flex items-center gap-2.5">
      {b.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/platform/logo?v=${encodeURIComponent(b.logo)}`} alt={b.name} style={{ height: size }} className="w-auto max-w-[180px] object-contain" />
      ) : (
        <span style={{ height: size, width: size }} className="flex items-center justify-center rounded-xl bg-brand font-bold text-white">DT</span>
      )}
      {!b.logo && <span className="text-sm text-gray-600">{b.name}</span>}
    </div>
  );
}
