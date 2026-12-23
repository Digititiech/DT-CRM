"use client";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export function SignOutButton({ label }: { label: string }) {
  const router = useRouter();
  return (
    <button
      onClick={async () => {
        await authClient.signOut();
        router.replace("/login");
      }}
      className="w-full rounded-md px-3 py-1.5 text-start hover:bg-background"
    >
      {label}
    </button>
  );
}
