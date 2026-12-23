"use client";
import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { sendAction } from "../actions";

export function Composer({ conversationId }: { conversationId: string }) {
  const t = useTranslations("inbox");
  const form = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState(false);

  function submit(fd: FormData) {
    setError(null);
    start(async () => {
      const r = await sendAction(conversationId, fd);
      if (r.ok) form.current?.reset();
      else setError(r.error ?? t("failed"));
    });
  }

  return (
    <form ref={form} action={submit} className={`border-t border-line p-3 ${note ? "bg-amber-50" : "bg-surface"}`}>
      {error && <p role="alert" className="mb-2 text-sm text-red-700">{error}</p>}
      <div className="flex items-end gap-2">
        <textarea
          name="text"
          rows={2}
          placeholder={note ? t("note") : t("write")}
          className="min-h-11 flex-1 resize-y rounded-md border border-line bg-surface px-3 py-2 outline-none focus:border-brand"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              form.current?.requestSubmit();
            }
          }}
        />
        <button disabled={pending} className="rounded-md bg-brand px-4 py-2 font-medium text-brand-ink disabled:opacity-60">
          {t("send")}
        </button>
      </div>
      <div className="mt-2 flex items-center gap-4 text-sm text-muted">
        <label className="flex items-center gap-1">
          <input type="checkbox" name="note" checked={note} onChange={(e) => setNote(e.target.checked)} />
          {t("note")}
        </label>
        <label className="cursor-pointer">
          {t("attach")}
          <input type="file" name="file" className="ms-2 text-xs" />
        </label>
      </div>
    </form>
  );
}
