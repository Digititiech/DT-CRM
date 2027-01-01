"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actorOf } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin/guard";
import { withActor } from "@/db/client";
import { createNumber } from "@/lib/admin/numbers";
import { guideSeen } from "@/lib/getting-started";
import { DAYS, getCompanySettings, saveSection, type Day } from "@/lib/settings/company";
import { saveTemplate } from "@/lib/templates/service";

type Result = { ok: true } | { ok: false; error: string };
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : "error" });

/** One set of hours for the ticked days; days with hours of their own are set later in the settings. */
export async function startHoursAction(v: { days: string[]; from: string; to: string }): Promise<Result> {
  try {
    const a = actorOf(await requireAdmin("company"));
    const { region } = await withActor(a, (tx) => getCompanySettings(tx));
    await saveSection(a, "region", { ...region, workingHours: Object.fromEntries(DAYS.map((d: Day) => [d, { open: v.days.includes(d), from: v.from, to: v.to }])) });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function startNumberAction(f: FormData): Promise<Result> {
  try {
    await createNumber(actorOf(await requireAdmin("numbers")), { phone: null, label: String(f.get("label") ?? ""), type: f.get("type") === "customer_service" ? "customer_service" : "sales", ownerUserId: null, handlers: [] });
    revalidatePath("/start");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function startTemplateAction(v: { name: string; bodyAr: string; bodyEn: string }): Promise<Result> {
  try {
    await saveTemplate(actorOf(await requireAdmin("templates")), null, v);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Finished, or left for later: it does not open by itself again. What is missing stays on the home page's list. */
export async function leaveGuideAction() {
  await guideSeen(actorOf(await requireAdmin()));
  revalidatePath("/", "layout");
  redirect("/");
}
