import type { SessionUser } from "@/lib/auth";
import { abilities } from "@/lib/guard";
import { canPlatform } from "@/lib/platform/staff";

/** What a page asks for, as its own guard does: [address, feature, extra?]. The longest match counts. */
const NEEDS: [string, string, string?][] = [
  ["/inbox", "inbox"], ["/work", "work"], ["/contacts", "contacts"], ["/contacts/import", "contacts", "import"], ["/tasks", "tasks"], ["/forms", "forms"],
  ["/finance", "finance"], ["/finance/expenses", "finance", "expenses"], ["/finance/reports", "finance", "reports"], ["/campaigns", "campaigns"], ["/reports", "reports"],
  ["/settings", "company"], ["/settings/users", "users"], ["/settings/privacy", "users"], ["/settings/numbers", "numbers"], ["/settings/types", "pipelines_setup"], ["/settings/fields", "pipelines_setup"],
  ["/settings/templates", "templates"], ["/settings/forms", "forms"], ["/settings/automations", "automations"], ["/settings/flows", "flows"], ["/settings/finance", "finance"],
  ["/settings/integrations", "api"], ["/settings/integrations/meta", "meta"], ["/settings/audit", "company"],
];

/**
 * Whether "open this page" in an article would really open it. Without this the link worked for admins and quietly
 * went back to the home page for everyone else.
 */
export function mayOpen(user: SessionUser, path: string): boolean {
  if (path.startsWith("/platform")) return !!user.platformRole && canPlatform({ id: user.loginId, platformRole: user.platformRole, platformPermissions: user.platformPermissions }, "companies.view");
  if (!user.companyId) return false;
  if (path.startsWith("/settings") && user.role !== "admin") return false;
  const need = NEEDS.filter(([p]) => path === p || path.startsWith(`${p}/`)).sort((a, b) => b[0].length - a[0].length)[0];
  if (!need) return true;
  const ab = abilities(user);
  return ab.can(need[1]) && (!need[2] || ab.extra(need[1], need[2]));
}
