"use client";
import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { formatPhone } from "@/lib/ui/phone";
import { Icon } from "@/components/icons";
import { groupDetailsAction, groupInviteAction, groupLeaveAction, groupMembersAction, groupRenameAction } from "../actions";

type Member = { phone: string | null; jid: string; name: string | null; admin: boolean; superAdmin: boolean };
type Group = { jid: string; name: string; members: Member[]; count: number; iAmAdmin: boolean };

/** A WhatsApp group: members, add/remove/admins, rename, invite link, leave. */
export function GroupPanel({ conversationId, canWrite }: { conversationId: string; canWrite: boolean }) {
  const t = useTranslations("inbox.groupPanel");
  const router = useRouter();
  const [g, setG] = useState<Group | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [phones, setPhones] = useState("");
  const [name, setName] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);

  const load = useCallback(async () => {
    const r = await groupDetailsAction(conversationId);
    if (r.ok) {
      setG(r.group);
      setErr(null);
    } else setErr(r.error);
  }, [conversationId]);
  useEffect(() => {
    let live = true;
    groupDetailsAction(conversationId).then((r) => {
      if (!live) return;
      if (r.ok) setG(r.group);
      else setErr(r.error);
    });
    return () => {
      live = false;
    };
  }, [conversationId]);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      setErr(null);
      setMsg(null);
      const r = await fn();
      if (!r.ok) return setErr(r.error ?? "error");
      setMsg(done);
      await load();
      router.refresh();
    });

  if (!g)
    return (
      <section className="space-y-2 px-5 py-4 text-sm">
        <h2 className="text-xs font-semibold text-subtle">{t("title")}</h2>
        {err ? <p className="text-danger">{err}</p> : <p className="text-muted">{t("loading")}</p>}
      </section>
    );
  const admin = canWrite && g.iAmAdmin;
  return (
    <section className="space-y-4 px-5 py-4 text-[13px]">
      <div>
        <h2 className="text-xs font-semibold text-subtle">{t("title")}</h2>
        <p className="text-muted">{t("count", { n: g.count })}</p>
        {!g.iAmAdmin && <p className="mt-1 text-xs text-amber-800">{t("notAdmin")}</p>}
      </div>
      {err && <p role="alert" className="rounded-lg bg-red-50 p-2 text-red-800">{err}</p>}
      {msg && <p role="status" className="text-emerald-700">{msg}</p>}

      {admin && (
        <div className="space-y-1.5">
          {name === null ? (
            <button type="button" onClick={() => setName(g.name)} className="text-brand underline">{t("rename")}</button>
          ) : (
            <div className="flex gap-1.5">
              <input aria-label={t("rename")} value={name} maxLength={25} onChange={(e) => setName(e.target.value)} className="h-9 min-w-0 flex-1 rounded-lg border border-line px-2" />
              <button type="button" disabled={pending} onClick={() => run(async () => { const r = await groupRenameAction(conversationId, name); if (r.ok) setName(null); return r; }, t("renamed"))} className="h-9 rounded-lg bg-brand px-3 font-semibold text-brand-ink">{t("save")}</button>
            </div>
          )}
        </div>
      )}

      {admin && (
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-subtle" htmlFor="gp-add">{t("add")}</label>
          <textarea id="gp-add" rows={2} dir="ltr" value={phones} onChange={(e) => setPhones(e.target.value)} placeholder="9715xxxxxxxx, 9689xxxxxxx" className="w-full rounded-lg border border-line px-2 py-1.5" />
          <button
            type="button"
            disabled={pending || !phones.trim()}
            onClick={() => run(async () => { const r = await groupMembersAction(conversationId, "add", phones.split(/[\s,،;]+/).filter(Boolean)); if (r.ok) setPhones(""); return r; }, t("added"))}
            className="h-9 rounded-lg bg-brand px-3 font-semibold text-brand-ink disabled:opacity-50"
          >
            {t("addBtn")}
          </button>
          <p className="text-[11px] text-subtle">{t("addHint")}</p>
        </div>
      )}

      <ul className="divide-y divide-line-soft">
        {g.members.map((m) => {
          const who = m.name || (m.phone ? formatPhone(m.phone) : m.jid.split("@")[0]);
          return (
            <li key={m.jid} className="flex items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{who}</span>
                {m.phone && m.name && <bdi dir="ltr" className="text-[11px] text-subtle">{formatPhone(m.phone)}</bdi>}
              </span>
              {(m.admin || m.superAdmin) && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-800">{t("adminBadge")}</span>}
              {admin && m.phone && !m.superAdmin && (
                <span className="flex gap-1">
                  <button type="button" disabled={pending} title={m.admin ? t("demote") : t("promote")} aria-label={`${m.admin ? t("demote") : t("promote")}: ${who}`} onClick={() => run(() => groupMembersAction(conversationId, m.admin ? "demote" : "promote", [m.phone!]), t("updated"))} className="rounded p-1 text-muted hover:bg-background">
                    <Icon name={m.admin ? "chevron" : "check"} size={14} />
                  </button>
                  <button type="button" disabled={pending} title={t("remove")} aria-label={`${t("remove")}: ${who}`} onClick={() => run(() => groupMembersAction(conversationId, "remove", [m.phone!]), t("removed"))} className="rounded p-1 text-red-700 hover:bg-red-50">
                    <Icon name="close" size={14} />
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {canWrite && (
        <div className="space-y-1.5">
          <button type="button" disabled={pending} onClick={() => start(async () => { const r = await groupInviteAction(conversationId, false); if (r.ok) setLink(r.link ?? null); else setErr(r.error); })} className="text-brand underline">{t("invite")}</button>
          {link && (
            <div className="flex items-center gap-1.5">
              <code dir="ltr" className="min-w-0 flex-1 truncate rounded bg-line-soft px-1.5 py-1 text-[11px]">{link}</code>
              <button type="button" onClick={() => void navigator.clipboard.writeText(link).then(() => setMsg(t("copied")))} className="text-xs text-brand">{t("copy")}</button>
              {admin && <button type="button" onClick={() => start(async () => { const r = await groupInviteAction(conversationId, true); if (r.ok) setLink(r.link ?? null); else setErr(r.error); })} className="text-xs text-muted">{t("reset")}</button>}
            </div>
          )}
        </div>
      )}

      {canWrite && (
        <div className="border-t border-line-soft pt-3">
          {confirmLeave ? (
            <div className="space-y-2 rounded-lg bg-red-50 p-2.5">
              <p className="text-red-900">{t("leaveConfirm")}</p>
              <div className="flex gap-2">
                <button type="button" disabled={pending} onClick={() => run(() => groupLeaveAction(conversationId), t("left"))} className="h-8 rounded-lg bg-red-700 px-3 text-white">{t("leave")}</button>
                <button type="button" onClick={() => setConfirmLeave(false)} className="h-8 rounded-lg border border-line px-3">{t("cancel")}</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmLeave(true)} className="text-red-700 underline">{t("leave")}</button>
          )}
        </div>
      )}
    </section>
  );
}

/** On smaller screens (no side pane): opens the group panel over the chat. */
export function GroupButton({ conversationId, canWrite }: { conversationId: string; canWrite: boolean }) {
  const t = useTranslations("inbox.groupPanel");
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="rounded-lg px-2 py-1.5 text-sm text-brand hover:bg-brand-soft xl:hidden">{t("title")}</button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label={t("title")} className="fixed inset-0 z-[60] flex justify-end bg-black/30 xl:hidden" onClick={() => setOpen(false)}>
          <div className="h-full w-full max-w-sm overflow-y-auto bg-surface" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-end p-2">
              <button type="button" onClick={() => setOpen(false)} aria-label={t("cancel")} className="rounded-lg p-2 text-subtle hover:bg-background"><Icon name="close" size={18} /></button>
            </div>
            <GroupPanel conversationId={conversationId} canWrite={canWrite} />
          </div>
        </div>
      )}
    </>
  );
}
