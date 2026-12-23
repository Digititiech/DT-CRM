"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { qrAction, statusAction, unlinkAction } from "../actions";

/** Shows a QR to link the number, refreshes it, and stops once the phone is linked. */
export function LinkPanel({ numberId, status }: { numberId: string; status: string }) {
  const t = useTranslations("settings");
  const router = useRouter();
  const [qr, setQr] = useState<{ src: string; seconds: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!qr) return;
    const poll = setInterval(async () => {
      const st = await statusAction(numberId);
      if (st === "connected") {
        setQr(null);
        router.refresh();
      }
    }, 3000);
    const renew = setTimeout(async () => {
      const r = await qrAction(numberId);
      if (r.ok) setQr({ src: r.qr, seconds: r.seconds });
    }, qr.seconds * 1000);
    return () => {
      clearInterval(poll);
      clearTimeout(renew);
    };
  }, [qr, numberId, router]);

  const btn = "rounded-md border border-line px-3 py-1.5 text-sm hover:bg-background disabled:opacity-60";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {status !== "connected" && (
          <button
            disabled={pending}
            className={btn}
            onClick={() =>
              start(async () => {
                setError(null);
                const r = await qrAction(numberId);
                if (r.ok) setQr({ src: r.qr, seconds: r.seconds });
                else setError(r.error);
              })
            }
          >
            {t("link")}
          </button>
        )}
        <button disabled={pending} className={btn} onClick={() => start(async () => void (await statusAction(numberId)))}>
          {t("refresh")}
        </button>
        {status === "connected" && (
          <button disabled={pending} className={btn} onClick={() => start(async () => void (await unlinkAction(numberId)))}>
            {t("unlink")}
          </button>
        )}
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      {qr && (
        <div className="flex items-start gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr.src} alt="QR" className="h-56 w-56 rounded border border-line bg-white p-2" />
          <div className="space-y-1 text-sm">
            <p>{t("scan")}</p>
            <p className="text-muted">{t("qrExpires", { seconds: qr.seconds })}</p>
          </div>
        </div>
      )}
    </div>
  );
}
