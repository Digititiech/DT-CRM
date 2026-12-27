import { requireSettings } from "@/lib/guard";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { listTemplates } from "@/lib/templates/service";
import { render } from "@/lib/templates/render";
import { getCompanySettings } from "@/lib/settings/company";
import { withActor } from "@/db/client";
import { VariableText } from "@/components/variable-text";
import { listForms } from "@/lib/forms/service";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { saveTemplateAction } from "./actions";
import { deleteTemplateConfirmed } from "../../delete-actions";
import { ConfirmDelete } from "@/components/confirm-delete";

/** Templates from the design: grouped list and an editor with a live-filled preview. */
export default async function Templates({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const sp = await searchParams;
  const user = await requireSettings("templates");
  const t = await getTranslations("templates");
  const list = await listTemplates(actorOf(user));
  const tv = await getTranslations("variables");
  const formTokens = (await listForms(actorOf(user))).map((f) => ({ token: `{{form:${f.slug}}}`, label: tv("formLink", { name: f.name }) }));
  const editing = sp.edit === "new" ? null : list.find((x) => x.id === sp.edit);
  const open = sp.edit === "new" || !!editing;
  const groups = new Map<string, typeof list>();
  for (const x of list) groups.set(x.category ?? "", [...(groups.get(x.category ?? "") ?? []), x]);
  const cs = await withActor(actorOf(user), (tx) => getCompanySettings(tx));
  const sample = {
    contact: { name: "مريم الكعبي", phone: "971501234567" },
    user: { name: user.name },
    request: { ref: 4182, type: "طلب VIP" },
    company: { name: user.companyName ?? "شركتك", slug: "office", legalName: cs.company.legalNameAr, phone: cs.company.phone, email: cs.company.email, website: cs.company.website, reviewLink: cs.rating.reviewLink || "https://g.page/r/…" },
    baseUrl: "https://…",
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex-1 text-[22px] font-bold">{t("title")}</h2>
        <Link href="/settings/templates?edit=new" className="flex h-10 items-center rounded-[10px] bg-brand px-4 font-semibold text-brand-ink">+ {t("new")}</Link>
      </div>
      <p className="text-sm text-gray-600">{t("help")}</p>
      <div className="flex flex-wrap items-start gap-4">
        <section className="flex min-w-0 flex-[1_1_300px] flex-col gap-3">
          {list.length === 0 && <p className="rounded-[14px] border border-dashed border-line p-6 text-center text-sm text-muted">{t("none")}</p>}
          {[...groups.entries()].map(([cat, items]) => (
            <div key={cat} className="flex flex-col gap-1.5">
              <h3 className="text-xs font-semibold text-subtle">{cat || t("uncategorised")}</h3>
              {items.map((x) => (
                <Link key={x.id} href={`/settings/templates?edit=${x.id}`} aria-current={editing?.id === x.id ? "page" : undefined} className={`rounded-xl border px-4 py-3 text-foreground ${editing?.id === x.id ? "border-brand bg-teal-50" : "border-line bg-surface hover:bg-background"}`}>
                  <div className="font-semibold">{x.name}{x.attachmentName ? " 📎" : ""}</div>
                  <div className="line-clamp-2 text-[13px] text-gray-500">{x.bodyAr || x.bodyEn}</div>
                </Link>
              ))}
            </div>
          ))}
        </section>
        {open && (
          <section className="flex min-w-0 flex-[2_1_420px] flex-col gap-3 rounded-[14px] border border-line bg-surface p-5">
            <ActionForm action={saveTemplateAction.bind(null, editing?.id ?? null)} className="grid gap-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm"><span className="font-semibold">{t("name")}</span><input name="name" required defaultValue={editing?.name ?? ""} className={inputCls} /></label>
                <label className="grid gap-1 text-sm"><span className="font-semibold">{t("category")}</span><input name="category" defaultValue={editing?.category ?? ""} className={inputCls} /></label>
              </div>
              <div className="grid gap-1 text-sm"><span className="font-semibold">{t("bodyAr")}</span><VariableText key={`ar-${editing?.id ?? "new"}`} name="bodyAr" rows={5} label={t("bodyAr")} defaultValue={editing?.bodyAr ?? ""} extra={formTokens} /></div>
              <div className="grid gap-1 text-sm"><span className="font-semibold">{t("bodyEn")}</span><VariableText key={`en-${editing?.id ?? "new"}`} name="bodyEn" rows={4} dir="ltr" label={t("bodyEn")} defaultValue={editing?.bodyEn ?? ""} extra={formTokens} /></div>
              <div className="grid gap-1 text-sm">
                <span className="font-semibold">{t("attachment")}</span>
                {editing?.attachmentName && (
                  <span className="flex flex-wrap items-center gap-3 text-sm">
                    <span>📎 {editing.attachmentName}</span>
                    <label className="flex items-center gap-1 text-xs text-danger"><input type="checkbox" name="removeAttachment" /> {t("removeAttachment")}</label>
                  </span>
                )}
                <input type="file" name="attachment" accept="image/jpeg,image/png,image/webp,application/pdf" className="text-sm" />
                <span className="text-xs text-muted">{t("attachmentHelp")}</span>
              </div>
              <div className="flex gap-2">
                <button className={btnCls}>{t("save")}</button>
                <Link href="/settings/templates" className="flex h-10 items-center rounded-[10px] border border-line px-4 text-sm">{t("cancel")}</Link>
              </div>
            </ActionForm>
            {editing && (
              <>
                <div className="rounded-xl bg-chat p-4">
                  <div className="mb-1 text-xs font-semibold text-gray-600">{t("preview")}</div>
                  <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-se-sm bg-bubble-out px-3.5 py-2 text-sm">{render(editing.bodyAr || editing.bodyEn, sample)}</div>
                </div>
                <ConfirmDelete variant="link" action={deleteTemplateConfirmed.bind(null, editing.id)} title={t("deleteTitle", { name: editing.name })} body={t("deleteBody")} redirectTo="/settings/templates" />
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
