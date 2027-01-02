import { channelOf as kindOf } from "@/lib/channels";
import Link from "next/link";
import { formatPhone } from "@/lib/ui/phone";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { abilities, requireFeature } from "@/lib/guard";
import { getThread, listConversations } from "@/lib/inbox/service";
import { getContact, userNames } from "@/lib/work/service";
import { avatarColors, initialOf } from "@/lib/ui/avatar";
import { Icon } from "@/components/icons";
import { Thread } from "./thread";
import { listTemplates } from "@/lib/templates/service";
import { render } from "@/lib/templates/render";
import { getCompanySettings } from "@/lib/settings/company";
import { withActor } from "@/db/client";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { eq } from "drizzle-orm";
import { ThreadHeaderActions } from "./header-actions";
import { myNumbers } from "@/lib/inbox/numbers";
import { GroupButton, GroupPanel } from "./group-panel";
import { contactFieldDefs } from "@/lib/contacts/fields-admin";

/** Middle pane (conversation) and end pane (customer) from the approved design. */
export default async function ThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ThreadView id={id} />;
}

/**
 * One conversation. `embed`: shown in the side drawer of a card or customer page (/chat/<id>):
 * no back link to the inbox, and switching numbers stays in the drawer.
 */
export async function ThreadView({ id, embed = false }: { id: string; embed?: boolean }) {
  const user = await requireFeature("inbox");
  const actor = actorOf(user);
  const a = abilities(user);
  const t = await getTranslations("inbox");
  const locale = await getLocale();
  const thread = await getThread(actor, id);
  if (!thread) notFound();
  const { conv, channels, messages } = thread;
  const channelOf = new Map(channels.map((c) => [c.conversationId, c]));
  const labels = [...new Map(channels.map((c) => [c.numberId, c])).values()];
  // The customer's messages nobody responsible has read: the last ones of each channel, as many as it counts.
  const unread = new Set(channels.flatMap((c) => (c.unread ? messages.filter((m) => m.conversationId === c.conversationId && m.direction === "in").slice(-c.unread).map((m) => m.id) : [])));
  const [people, contact, targets, templates, company] = await Promise.all([
    userNames(actor),
    getContact(actor, conv.contactId),
    listConversations(actor, "all", undefined, 100),
    a.can("templates") ? listTemplates(actor) : [],
    getDb().select({ name: s.company.name, slug: s.company.slug }).from(s.company).where(eq(s.company.id, user.companyId)).then((r) => r[0]),
  ]);
  const cs = await withActor(actor, (tx) => getCompanySettings(tx));
  const mine = await myNumbers(actor);
  // Only numbers that can reach this customer (a mailbox needs an address, a group its own numbers).
  const dialable = !conv.contactPhone.includes(":") && !conv.contactPhone.startsWith("tenant-");
  const sendFrom = mine.numbers
    .filter((n) => channels.some((c) => c.numberId === n.id) || (!conv.isGroup && (n.type === "email" ? !!contact?.contact.email : dialable && ["whatsapp_qr", "whatsapp_meta"].includes(kindOf(n.type)))))
    .map((n) => ({ id: n.id, label: n.label, down: n.status !== "connected", email: n.type === "email" }));
  const tctx = {
    contact: { id: conv.contactId, name: conv.contactName, phone: conv.contactPhone, custom: (contact?.contact.custom ?? {}) as Record<string, unknown> },
    fields: await withActor(actor, (tx) => contactFieldDefs(tx)),
    user: { name: user.name },
    company: { ...company, legalName: cs.company.legalNameAr, phone: cs.company.phone, email: cs.company.email, website: cs.company.website, reviewLink: cs.rating.reviewLink },
    baseUrl: process.env.BETTER_AUTH_URL,
    dateFormat: cs.region.dateFormat,
  };
  const quick = templates.map((tp) => ({ id: tp.id, name: tp.name, text: render((locale === "en" && tp.bodyEn) || tp.bodyAr || tp.bodyEn, tctx), attachment: tp.attachmentName ?? null }));
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const team = people.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name }));
  const openItems = (contact?.items ?? []).filter((i) => i.status === "open" && !i.archivedAt);
  const name = conv.contactName ?? (conv.isGroup ? t("group") : `+${conv.contactPhone}`);
  // Email chats: a subject line on a message only when the thread's subject changes.
  const subjects = messages.reduce<{ key: string; out: (string | null)[] }>(
    (acc, m) => {
      const k = m.emailSubject ? m.emailSubject.replace(/^((re|fwd?|رد)\s*:\s*)+/i, "").trim().toLowerCase() : null;
      if (k && k !== acc.key) return { key: k, out: [...acc.out, m.emailSubject] };
      return { key: acc.key, out: [...acc.out, null] };
    },
    { key: "", out: [] },
  ).out;
  return (
    <div className={embed ? "flex h-full bg-surface" : "fixed inset-x-0 top-[var(--vvt,0px)] z-50 flex h-[var(--vvh,100dvh)] bg-surface md:static md:z-auto md:h-auto md:min-w-0 md:flex-1"}>
      <section aria-label={name} className="flex min-w-0 flex-1 flex-col bg-chat">
        <header className="flex h-[68px] shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
          {!embed && (
            <Link href="/inbox" aria-label={t("title")} className="rounded-lg p-2 text-brand md:hidden">
              <Icon name="chevron" size={20} className="rotate-90 rtl:-rotate-90" />
            </Link>
          )}
          <span className="flex h-10 w-10 items-center justify-center rounded-full font-semibold" style={avatarColors(conv.contactPhone)}>
            {initialOf(conv.contactName)}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-bold">{name}</div>
            <div className="truncate text-xs text-subtle">
              {conv.isGroup ? t("group") : <bdi dir="ltr">{formatPhone(conv.contactPhone)}</bdi>} · <span title={labels.map((c) => c.label).join("، ")}>{labels.map((c) => c.label).join("، ")}</span>
            </div>
          </div>
          {conv.isGroup && <GroupButton conversationId={conv.id} canWrite={a.can("inbox", "write")} />}
          <ThreadHeaderActions
            afterDelete={embed ? "/chat/none" : "/inbox"}
            conversationId={conv.id}
            starred={conv.starred}
            unowned={!conv.ownerUserId}
            canClaim={a.can("team_inbox", "write")}
            canTransfer={a.can("inbox", "write") && user.role !== "agent"}
            team={team.filter((p) => p.id !== conv.ownerUserId)}
            canDelete={user.role === "admin"}
            contactLabel={name}
          />
        </header>
        {!conv.ownerUserId && !conv.isGroup && a.can("team_inbox", "write") && (
          <div className="flex items-center gap-2 border-b border-orange-200 bg-orange-50 px-4 py-2 text-[13px] text-orange-900">
            <Icon name="contacts" size={16} />
            {t("claimHelp")}
          </div>
        )}
        <Thread
          conversationId={conv.id}
          channelIds={channels.map((c) => c.conversationId)}
          unread={conv.unread}
          numbers={sendFrom}
          numberId={thread.sendFrom}
          messages={messages.map((m, i) => ({
            number: { id: channelOf.get(m.conversationId)?.numberId ?? "", label: channelOf.get(m.conversationId)?.label ?? "", email: channelOf.get(m.conversationId)?.type === "email" },
            voice: m.voice,
            seconds: m.durationSec,
            deliveredAt: m.deliveredAt?.toISOString() ?? null,
            readAt: m.readAt?.toISOString() ?? null,
            readBy: m.readByUserId ? (nameOf.get(m.readByUserId) ?? null) : null,
            readOnPhone: m.readVia === "phone",
            unread: unread.has(m.id),
            id: m.id,
            direction: m.direction,
            kind: m.kind,
            body: m.body,
            hasMedia: !!m.mediaPath,
            status: m.status,
            at: m.createdAt.toISOString(),
            scheduledAt: m.scheduledAt?.toISOString() ?? null,
            replyToId: m.replyToId,
            forwarded: m.forwarded,
            mine: m.sentByUserId === user.id,
            cancellable: m.sentByUserId === user.id || !m.sentByUserId || user.role !== "agent",
            senderName: m.sentByUserId ? (nameOf.get(m.sentByUserId) ?? null) : m.direction === "out" && m.senderName ? t("formerStaff", { name: m.senderName }) : null,
            origin: m.origin,
            author: conv.isGroup && m.direction === "in" ? (m.senderName ?? (m.senderPhone ? `+${m.senderPhone}` : null)) : null,
            subject: subjects[i],
          }))}
          contactName={name}
          templates={quick}
          team={team}
          targets={targets.filter((c) => c.contactId !== conv.contactId).map((c) => ({ id: c.id, name: c.contactName ?? `+${c.contactPhone}`, number: c.numberLabel }))}
          can={{
            write: a.can("inbox", "write"),
            notes: a.can("notes", "write"),
            schedule: a.can("scheduled", "write"),
            attach: a.extra("inbox", "attachments") || user.role !== "agent",
            forward: a.extra("inbox", "forward") || user.role !== "agent",
            deleteMessages: user.role !== "agent" || a.extra("inbox", "delete_messages"),
          }}
        />
      </section>

      <aside aria-label={t("openContact")} className="relative hidden w-[300px] shrink-0 overflow-y-auto border-s border-line bg-surface xl:block">
        <div className="flex flex-col items-center gap-2 border-b border-line-soft px-5 pb-4 pt-6">
          <span className="flex h-16 w-16 items-center justify-center rounded-full text-2xl font-bold" style={avatarColors(conv.contactPhone)}>
            {conv.isGroup ? <Icon name="contacts" size={28} /> : initialOf(conv.contactName)}
          </span>
          <div className="text-base font-bold">{name}</div>
          {conv.isGroup && <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs text-sky-800">{t("group")} · {conv.numberLabel}</span>}
          <div className="flex flex-wrap justify-center gap-1.5">
            {(contact?.tags ?? []).map((tg) => (
              <span key={tg.id} className="rounded-full bg-violet-100 px-2.5 py-0.5 text-xs text-violet-800">{tg.name}</span>
            ))}
          </div>
          {a.can("contacts") && !conv.isGroup && (
            <Link href={`/contacts/${conv.contactId}`} className="text-sm text-brand underline">{t("openContact")}</Link>
          )}
        </div>
        {conv.isGroup ? (
          <GroupPanel conversationId={conv.id} canWrite={a.can("inbox", "write")} />
        ) : (
        <>
        <dl className="grid grid-cols-2 gap-3 border-b border-line-soft px-5 py-4 text-[13px]">
          <div>
            <dt className="mb-1 text-xs font-semibold text-subtle">{t("owner")}</dt>
            <dd className="font-medium">{conv.ownerUserId ? (nameOf.get(conv.ownerUserId) ?? "—") : t("filters.unassigned")}</dd>
          </div>
          <div>
            <dt className="mb-1 text-xs font-semibold text-subtle">{t("followers")}</dt>
            <dd>{contact?.followers.length ? contact.followers.map((f) => nameOf.get(f) ?? "—").join("، ") : t("none")}</dd>
          </div>
        </dl>
        <section className="space-y-2 px-5 py-4">
          <h2 className="text-xs font-semibold text-subtle">{t("openRequests")}</h2>
          {openItems.length === 0 && <p className="text-[13px] text-subtle">{t("none")}</p>}
          {openItems.map((i) => (
            <Link key={i.id} href={`/work/item/${i.id}`} className="block rounded-xl border border-line p-3 hover:bg-background">
              <div className="flex justify-between gap-2 text-[13px] font-semibold">
                <span>{locale === "en" ? i.typeNameEn : i.typeName}</span>
                <span dir="ltr" className="text-subtle">#{i.ref}</span>
              </div>
            </Link>
          ))}
        </section>
        </>
        )}
      </aside>
    </div>
  );
}
