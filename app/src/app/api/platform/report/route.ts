import { getSessionUser } from "@/lib/auth";
import { companiesWithStats } from "@/lib/platform/stats";

/** Platform usage report as CSV (Excel). */
export async function GET() {
  const u = await getSessionUser();
  if (!u?.platformRole) return new Response("forbidden", { status: 403 });
  try {
    const list = await companiesWithStats({ id: u.loginId, platformRole: u.platformRole, platformPermissions: u.platformPermissions }, undefined, "reports");
    const cell = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const rows = [
      ["company", "slug", "plan", "status", "users_active", "users", "numbers", "numbers_connected", "contacts", "open_cards", "messages_30d", "last_login", "trial_ends", "paid_until"],
      ...list.map((c) => [c.name, c.slug, c.plan, c.status, c.stats?.active_users, c.stats?.users, c.stats?.numbers, c.stats?.numbers_connected, c.stats?.contacts, c.stats?.open_cards, c.stats?.messages_30d, c.stats?.last_login ? new Date(c.stats.last_login).toISOString() : "", c.trialEndsAt?.toISOString() ?? "", c.subscriptionEndsAt?.toISOString() ?? ""]),
    ];
    return new Response("\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n"), {
      headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="platform-usage-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" },
    });
  } catch {
    return new Response("forbidden", { status: 403 });
  }
}
