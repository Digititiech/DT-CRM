"use server";
import { companyDial } from "@/lib/settings/company";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { actorOf } from "@/lib/auth";
import { assertConfirmed } from "@/lib/delete/service";
import { assertExtra, assertFeature } from "@/lib/guard";
import { normalizePhone } from "@/lib/phone/countries";
import * as flows from "@/lib/flows/service";
import { PRESETS } from "@/lib/flows/presets";
import type { FlowDef, FlowIssue } from "@/lib/flows/types";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string; issues?: FlowIssue[] };
const AR: [RegExp, string][] = [
  [/name required/, "اكتب اسم المسار."],
  [/not ready/, "أكمل النواقص المعلّمة ثم انشر."],
  [/publish the flow/, "انشر المسار وشغّله أولاً."],
  [/date has passed/, "الموعد مضى، اختر تاريخاً قادماً."],
  [/re-entry rule/, "خيار دخول العميل لا يسمح بدخوله مرة أخرى."],
  [/still going/, "انتهى هذا التشغيل من قبل."],
  [/only a failed run/, "تُعاد المحاولة لتشغيل فاشل فقط."],
  [/customer, card or document not found/, "لا يوجد عميل بهذا الرقم."],
  [/forbidden|unauthorized/, "ليست لديك صلاحية لهذا الإجراء."],
];
async function run<T extends object>(f: () => Promise<T>, paths: string[] = []): Promise<Result<T>> {
  try {
    const r = await f();
    for (const p of ["/settings/flows", ...paths]) revalidatePath(p);
    return { ok: true, ...r };
  } catch (e) {
    const m = e instanceof Error ? e.message : "error";
    return { ok: false, error: (await getLocale()) === "en" ? m : (AR.find(([re]) => re.test(m))?.[1] ?? m), issues: e instanceof flows.FlowError ? e.issues : undefined };
  }
}
const editor = async () => actorOf(await assertFeature("flows", "write"));
const withExtra = async (x: string) => {
  await assertExtra("flows", x);
  return editor();
};

export async function createFlowAction(preset: string | null) {
  return run(async () => {
    const a = await editor();
    const en = (await getLocale()) === "en";
    const p = PRESETS.find((x) => x.key === preset);
    return { id: await flows.createFlow(a, p ? (en ? p.en : p.ar) : en ? "New flow" : "مسار جديد", p?.def) };
  });
}
export async function saveFlowAction(id: string, v: { name: string; def: FlowDef }) {
  return run(async () => ({ issues: await flows.saveFlowDraft(await editor(), id, v) }), [`/settings/flows/${id}`]);
}
export async function publishFlowAction(id: string, v: { name: string; def: FlowDef }) {
  return run(async () => {
    const a = await withExtra("publish");
    await flows.saveFlowDraft(a, id, v);
    return { version: await flows.publishFlow(a, id) };
  }, [`/settings/flows/${id}`]);
}
export async function toggleFlowAction(id: string, on: boolean) {
  return run(async () => (await flows.setFlowActive(await withExtra("publish"), id, on), {}), [`/settings/flows/${id}`]);
}
export async function restoreVersionAction(id: string, version: number) {
  return run(async () => (await flows.restoreVersion(await editor(), id, version), {}), [`/settings/flows/${id}`]);
}
export async function deleteFlowAction(id: string, word: string) {
  return run(async () => {
    assertConfirmed(word);
    await flows.deleteFlow(await withExtra("publish"), id);
    return {};
  });
}
export async function runNowAction(id: string, phone: string) {
  return run(async () => {
    const a = await withExtra("run");
    const n = normalizePhone(phone, await withActor(a, companyDial));
    const [c] = n ? await withActor(a, (tx) => tx.select({ id: s.contact.id }).from(s.contact).where(eq(s.contact.phone, n.digits))) : [];
    if (!c) throw new Error("customer, card or document not found");
    return flows.runFlowNow(a, id, { contactId: c.id });
  }, [`/settings/flows/${id}`]);
}
export async function cancelRunAction(runId: string) {
  return run(async () => (await flows.cancelRun(await withExtra("run"), runId), {}), [`/settings/flows/runs/${runId}`]);
}
export async function cancelAllAction(id: string) {
  return run(async () => ({ n: await flows.cancelRuns(await withExtra("run"), id) }), [`/settings/flows/${id}`]);
}
export async function retryRunAction(runId: string) {
  return run(async () => (await flows.retryRun(await withExtra("run"), runId), {}), [`/settings/flows/runs/${runId}`]);
}
export async function flowSettingsAction(v: { paused?: boolean; dailyCap?: number }) {
  return run(async () => ({ settings: await flows.updateFlowSettings(await withExtra("publish"), { ...(v.paused === undefined ? {} : { paused: v.paused === true }), ...(v.dailyCap === undefined ? {} : { dailyCap: Math.min(50, Math.max(1, Math.trunc(Number(v.dailyCap)) || 5)) }) }) }));
}
