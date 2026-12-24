"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSessionIds, getSessionUser } from "@/lib/auth";
import { FEATURE_KEYS } from "@/lib/permissions/features";
import { createCompany, deleteEmptyCompany, setCompanyFeatures, switchCompany, type PlatformUser } from "@/lib/platform/companies";

type Result = { ok: true } | { ok: false; error: string };

async function platformUser(): Promise<PlatformUser & { sessionId: string }> {
  const ids = await getSessionIds();
  const u = await getSessionUser();
  if (!ids || !u?.platformRole) throw new Error("forbidden");
  return { id: u.id, platformRole: u.platformRole, sessionId: ids.sessionId };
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
    await createCompany(p, {
      name: String(f.get("name") ?? ""),
      slug: String(f.get("slug") ?? ""),
      owner: { name: String(f.get("ownerName") ?? ""), email: String(f.get("ownerEmail") ?? ""), password: String(f.get("ownerPassword") ?? "") },
      limits: { users: Number(f.get("maxUsers") || 0) || 0, numbers: Number(f.get("maxNumbers") || 0) || 0 },
    });
    revalidatePath("/platform");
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

export async function deleteCompanyAction(companyId: string) {
  const p = await platformUser();
  await deleteEmptyCompany(p, companyId);
  revalidatePath("/platform");
}

export async function saveFeaturesAction(companyId: string, f: FormData): Promise<Result> {
  try {
    const p = await platformUser();
    const features: Record<string, boolean> = {};
    for (const k of FEATURE_KEYS) features[k] = f.get(`f_${k}`) === "on";
    await setCompanyFeatures(p, companyId, features);
    revalidatePath("/platform");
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
