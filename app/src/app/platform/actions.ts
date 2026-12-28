"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSessionIds, getSessionUser } from "@/lib/auth";
import { FEATURE_KEYS } from "@/lib/permissions/features";
import { createCompany, setCompanyFeatures, switchCompany, type PlatformUser } from "@/lib/platform/companies";

type Result = { ok: true } | { ok: false; error: string };

async function platformUser(): Promise<PlatformUser & { sessionId: string }> {
  const ids = await getSessionIds();
  const u = await getSessionUser();
  if (!ids || !u?.platformRole) throw new Error("forbidden");
  return { id: u.id, platformRole: u.platformRole, platformPermissions: u.platformPermissions, sessionId: ids.sessionId };
}

export async function enterCompanyAction(companyId: string) {
  const p = await platformUser();
  await switchCompany(p, p.sessionId, companyId);
  redirect("/");
}

export async function exitCompanyAction() {
  const p = await platformUser();
  await switchCompany(p, p.sessionId, null);
  redirect("/platform");
}

export async function createCompanyAction(f: FormData): Promise<Result> {
  try {
    const p = await platformUser();
    const c = await createCompany(p, {
      name: String(f.get("name") ?? ""),
      slug: String(f.get("slug") ?? ""),
      owner: { name: String(f.get("ownerName") ?? ""), email: String(f.get("ownerEmail") ?? ""), password: String(f.get("ownerPassword") ?? "") },
    });
    const { setCompanyPlan, setCompanyService, PLAN_KEYS } = await import("@/lib/platform/plans");
    const plan = String(f.get("plan") ?? "full");
    if ((PLAN_KEYS as readonly string[]).includes(plan)) await setCompanyPlan(p, c.companyId, plan as "full");
    const trialDays = Number(f.get("trialDays") || 0);
    if (trialDays > 0) await setCompanyService(p, c.companyId, { status: "trial", trialEndsAt: new Date(Date.now() + trialDays * 86_400_000) });
    revalidatePath("/platform", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: readable(e) };
  }
}

/** Shows the database's own reason (e.g. a duplicate) instead of the raw failed query. */
function readable(e: unknown) {
  const cause = (e as { cause?: { message?: string } })?.cause?.message;
  const msg = e instanceof Error ? e.message : "error";
  return cause ? cause : msg.startsWith("Failed query") ? "database error" : msg;
}

/** Archive (never delete directly): sign-in stops now, data is deleted after 48 hours unless restored. */
export async function archiveCompanyAction(companyId: string, word: string): Promise<Result> {
  try {
    const p = await platformUser();
    const { archiveCompany } = await import("@/lib/delete/service");
    await archiveCompany(p, companyId, word);
    revalidatePath("/platform", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

export async function restoreCompanyAction(companyId: string): Promise<Result> {
  try {
    const p = await platformUser();
    const { restoreCompany } = await import("@/lib/delete/service");
    await restoreCompany(p, companyId);
    revalidatePath("/platform", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

export async function saveFeaturesAction(companyId: string, f: FormData): Promise<Result> {
  try {
    const p = await platformUser();
    const features: Record<string, boolean> = {};
    for (const k of FEATURE_KEYS) features[k] = f.get(`f_${k}`) === "on";
    await setCompanyFeatures(p, companyId, features);
    revalidatePath("/platform", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

export async function startImportAction(companyId: string, f: FormData): Promise<Result> {
  try {
    const p = await platformUser();
    const { startImport } = await import("@/lib/platform/imports");
    await startImport(p, {
      companyId,
      locationId: String(f.get("locationId") ?? ""),
      locationName: String(f.get("locationName") ?? ""),
      token: String(f.get("token") ?? ""),
      steps: f.getAll("steps").map(String),
      since: String(f.get("since") ?? "") || null,
    });
    revalidatePath(`/platform/import/${companyId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

export async function saveSmtpAction(f: FormData): Promise<Result> {
  try {
    const p = await platformUser();
    const { saveSmtp } = await import("@/lib/mail/settings");
    await saveSmtp(p, {
      provider: f.get("provider") === "gmail" ? "gmail" : "smtp",
      host: String(f.get("host") ?? ""),
      port: Number(f.get("port") ?? 465),
      secure: f.get("secure") === "on",
      user: String(f.get("user") ?? ""),
      pass: String(f.get("pass") ?? ""),
      fromName: String(f.get("fromName") ?? ""),
      fromEmail: String(f.get("fromEmail") ?? ""),
    });
    revalidatePath("/platform/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

export async function testSmtpAction(f: FormData): Promise<Result> {
  try {
    const p = await platformUser();
    if (p.platformRole !== "admin") throw new Error("forbidden");
    const to = String(f.get("to") ?? "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new Error("bad email");
    const { sendMail } = await import("@/lib/mail/mailer");
    await sendMail(
      { to, subject: "DT-CRM — رسالة تجربة / test email", text: "إعدادات البريد تعمل.\nMail settings work.", html: "<p dir='rtl'>إعدادات البريد تعمل.</p><p>Mail settings work.</p>", kind: "test" },
      { strict: true },
    );
    revalidatePath("/platform/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

const day = (v: FormDataEntryValue | null) => (v ? new Date(`${v}T23:59:59+04:00`) : null);

export async function setPlanAction(companyId: string, f: FormData): Promise<Result> {
  try {
    const p = await platformUser();
    const { setCompanyPlan } = await import("@/lib/platform/plans");
    await setCompanyPlan(p, companyId, String(f.get("plan")) as "full");
    revalidatePath(`/platform/companies/${companyId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: readable(e) };
  }
}

export async function saveExtrasAction(companyId: string, f: FormData): Promise<Result> {
  try {
    const p = await platformUser();
    const { setCompanyExtras } = await import("@/lib/platform/plans");
    await setCompanyExtras(p, companyId, { extraUsers: f.get("extraUsers"), extraNumbers: f.get("extraNumbers") });
    revalidatePath(`/platform/companies/${companyId}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: readable(e) };
  }
}

export async function saveServiceAction(companyId: string, f: FormData): Promise<Result> {
  try {
    const p = await platformUser();
    const { setCompanyService } = await import("@/lib/platform/plans");
    const status = String(f.get("status"));
    await setCompanyService(p, companyId, {
      status: f.has("status") ? (status === "trial" || status === "suspended" ? status : "active") : undefined,
      trialEndsAt: f.has("trialEndsAt") ? day(f.get("trialEndsAt")) : undefined,
      subscriptionEndsAt: f.has("subscriptionEndsAt") ? day(f.get("subscriptionEndsAt")) : undefined,
      notes: String(f.get("notes") ?? ""),
    });
    revalidatePath(`/platform/companies/${companyId}`);
    revalidatePath("/platform/companies");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: readable(e) };
  }
}

export async function savePlansAction(f: FormData): Promise<Result> {
  try {
    const p = await platformUser();
    const { savePlans, PLAN_KEYS } = await import("@/lib/platform/plans");
    const { FEATURE_KEYS } = await import("@/lib/permissions/features");
    const plans = Object.fromEntries(
      PLAN_KEYS.map((k) => [
        k,
        {
          nameAr: String(f.get(`${k}_nameAr`) ?? ""),
          nameEn: String(f.get(`${k}_nameEn`) ?? ""),
          features: FEATURE_KEYS.filter((x) => f.get(`${k}_f_${x}`) === "on"),
          limits: { users: f.get(`${k}_users`), numbers: f.get(`${k}_numbers`), storageGb: f.get(`${k}_storage`) },
          billing: String(f.get(`${k}_billing`) ?? ""),
          pricing: {
            currency: f.get("currency"),
            monthly: f.get(`${k}_monthly`),
            yearly: f.get(`${k}_yearly`),
            extraUser: f.get(`${k}_extraUser`),
            extraNumber: f.get(`${k}_extraNumber`),
            offer: { on: f.get(`${k}_offerOn`) === "on", label: f.get(`${k}_offerLabel`), monthly: f.get(`${k}_offerMonthly`), yearly: f.get(`${k}_offerYearly`), endsOn: f.get(`${k}_offerEnds`) },
          },
        },
      ]),
    );
    await savePlans(p, plans, undefined, f.get("applyNow") === "on");
    const flows = f.get("rollout_flows");
    if (p.platformRole === "admin" && (flows === "house" || flows === "plans")) {
      const { getPlatformConfig, savePlatformSection } = await import("@/lib/platform/config");
      if ((await getPlatformConfig()).rollout.flows !== flows) await savePlatformSection(p, "rollout", { flows });
    }
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: readable(e) };
  }
}

export async function inviteStaffAction(f: FormData): Promise<Result> {
  try {
    const p = await platformUser();
    const { inviteStaff, PLATFORM_PERMS } = await import("@/lib/platform/staff");
    await inviteStaff(p, {
      name: String(f.get("name") ?? ""),
      email: String(f.get("email") ?? ""),
      role: f.get("role") === "admin" ? "admin" : "staff",
      perms: Object.fromEntries(PLATFORM_PERMS.map((k) => [k, f.get(`p_${k}`) === "on"])),
    });
    revalidatePath("/platform/staff");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: readable(e) };
  }
}

export async function updateStaffAction(userId: string, f: FormData): Promise<Result> {
  try {
    const p = await platformUser();
    const { updateStaff, PLATFORM_PERMS } = await import("@/lib/platform/staff");
    await updateStaff(p, userId, {
      role: f.get("role") === "admin" ? "admin" : "staff",
      perms: Object.fromEntries(PLATFORM_PERMS.map((k) => [k, f.get(`p_${k}`) === "on"])),
      active: f.get("active") === "on",
    });
    revalidatePath("/platform/staff");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: readable(e) };
  }
}

/* ---------- Lifecycle: pause / resume / full stop / reactivate ---------- */

async function lifecycle(companyId: string, fn: (p: PlatformUser) => Promise<unknown>): Promise<Result> {
  try {
    const p = await platformUser();
    await fn(p);
    revalidatePath(`/platform/companies/${companyId}`);
    revalidatePath("/platform/companies");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: readable(e) };
  }
}

export async function pauseCompanyAction(companyId: string, f: FormData): Promise<Result> {
  const { pauseCompany } = await import("@/lib/platform/lifecycle");
  const until = f.get("resumeAt");
  return lifecycle(companyId, (p) => pauseCompany(p, companyId, { resumeAt: until ? new Date(`${until}T00:00:00+04:00`) : null, extend: f.get("extend") === "on" }));
}
export async function resumeCompanyAction(companyId: string): Promise<Result> {
  const { resumeCompany } = await import("@/lib/platform/lifecycle");
  return lifecycle(companyId, (p) => resumeCompany(p, companyId));
}
export async function stopCompanyAction(companyId: string): Promise<Result> {
  const { stopCompany } = await import("@/lib/platform/lifecycle");
  return lifecycle(companyId, (p) => stopCompany(p, companyId));
}
export async function reactivateCompanyAction(companyId: string): Promise<Result> {
  const { reactivateCompany } = await import("@/lib/platform/lifecycle");
  return lifecycle(companyId, (p) => reactivateCompany(p, companyId));
}

/* ---------- Platform CRM (house) ---------- */

export async function convertProspectAction(workItemId: string, f: FormData): Promise<Result & { companyId?: string }> {
  try {
    const p = await platformUser();
    const { convertProspect } = await import("@/lib/platform/house");
    const made = await convertProspect(p, workItemId, {
      name: String(f.get("name") ?? ""),
      slug: String(f.get("slug") ?? ""),
      plan: String(f.get("plan") ?? "pro"),
      trialDays: Number(f.get("trialDays") || 0),
      ownerName: String(f.get("ownerName") ?? ""),
      ownerEmail: String(f.get("ownerEmail") ?? ""),
    });
    revalidatePath(`/work/item/${workItemId}`);
    revalidatePath("/platform", "layout");
    return { ok: true, companyId: made.companyId };
  } catch (e) {
    return { ok: false, error: readable(e) };
  }
}

/* ---------- Demo account ---------- */

export async function createDemoAction(): Promise<Result> {
  try {
    const p = await platformUser();
    const { ensureDemo } = await import("@/lib/platform/demo");
    await ensureDemo(p);
    revalidatePath("/platform/companies");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: readable(e) };
  }
}
export async function resetDemoAction(): Promise<Result> {
  try {
    const p = await platformUser();
    const { resetDemo } = await import("@/lib/platform/demo");
    await resetDemo(p);
    revalidatePath("/platform/companies");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: readable(e) };
  }
}
export async function demoLinkAction(on: boolean, renew: boolean): Promise<Result> {
  try {
    const p = await platformUser();
    const { setDemoLink } = await import("@/lib/platform/demo");
    await setDemoLink(p, on, renew);
    revalidatePath("/platform/companies");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: readable(e) };
  }
}
