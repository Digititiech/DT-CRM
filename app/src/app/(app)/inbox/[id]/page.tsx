import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature } from "@/lib/guard";
import { getThread } from "@/lib/inbox/service";
import { Composer } from "./composer";

export default async function Thread({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = (await requireFeature("inbox"));
  const t = await getTranslations("inbox");
  const fmt = await getFormatter();
  const thread = await getThread(actorOf(user), id);
  if (!thread) notFound();
  const { conv, messages } = thread;
  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between border-b border-line bg-surface px-5 py-3">
        <div>
          <div className="font-semibold">{conv.contactName ?? <bdi dir="ltr">+{conv.contactPhone}</bdi>}</div>
          <div className="text-sm text-muted">
            <bdi dir="ltr">+{conv.contactPhone}</bdi> · {t("on")} {conv.numberLabel}
          </div>
        </div>
      </header>
      <ol className="flex-1 space-y-2 overflow-y-auto p-5">
        {messages.map((m) => {
          const mine = m.direction === "out";
          const note = m.kind === "note";
          return (
            <li key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[70%] rounded-lg px-3 py-2 shadow-sm ${
                  note ? "border border-amber-300 bg-amber-50" : mine ? "bg-emerald-50" : "bg-surface"
                }`}
              >
                {note && <div className="mb-1 text-xs font-medium text-amber-700">{t("noteBadge")}</div>}
                {m.mediaPath && m.kind === "image" && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/media/${m.id}`} alt="" className="mb-1 max-h-72 rounded" />
                )}
                {m.mediaPath && m.kind === "audio" && <audio controls src={`/api/media/${m.id}`} className="mb-1" />}
                {m.mediaPath && m.kind === "video" && <video controls src={`/api/media/${m.id}`} className="mb-1 max-h-72" />}
                {m.mediaPath && m.kind === "document" && (
                  <a href={`/api/media/${m.id}`} className="mb-1 block text-brand underline" target="_blank">
                    {t("media.document")}
                  </a>
                )}
                {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                <div className="mt-1 text-end text-[11px] text-muted">
                  {fmt.dateTime(m.createdAt, { hour: "2-digit", minute: "2-digit" })}
                  {mine && !note && ` · ${t((["sending", "sent", "delivered", "read", "failed"].includes(m.status) ? m.status : "sent") as "sent")}`}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {conv.numberStatus !== "connected" && conv.numberStatus !== "logged_in" && (
        <div className="bg-amber-50 px-5 py-2 text-sm text-amber-800">{t("notLinked")}</div>
      )}
      <Composer conversationId={conv.id} />
    </div>
  );
}
