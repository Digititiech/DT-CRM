import { and, eq, isNotNull } from "drizzle-orm";
import { withSystem, type Db } from "@/db/client";
import * as s from "@/db/schema";
import type { MessagingProvider } from "@/lib/messaging/types";
import { activeCompanyIds } from "@/lib/tenancy";
import { companyEvent } from "@/lib/platform-api/events";
import { recordLinkedPhone } from "@/lib/admin/numbers";

/**
 * Checks every linked number. When one stops being connected, admins get an
 * alert once (not on every check); when it comes back, they are told too.
 */
export async function checkConnections(provider: MessagingProvider, db?: Db) {
  const changes: { id: string; from: string; to: string }[] = [];
  // One company's trouble must never leave the others unwatched.
  for (const companyId of await activeCompanyIds(db)) changes.push(...(await checkCompany(companyId, provider, db).catch((e) => (console.error("connection check failed", companyId, e instanceof Error ? e.name : "error"), []))));
  return changes;
}

async function checkCompany(companyId: string, provider: MessagingProvider, db?: Db) {
  const numbers = await withSystem(
    companyId,
    (tx) => tx.select().from(s.whatsappNumber).where(isNotNull(s.whatsappNumber.deviceId)),
    db,
  );
  const changes: { id: string; from: string; to: string }[] = [];
  for (const n of numbers) {
    let to: string;
    let phone: string | undefined;
    try {
      const st = await provider.getStatus(n.deviceId!);
      to = st.loggedIn ? "connected" : st.connected ? "connecting" : "disconnected";
      if (st.loggedIn) phone = st.phone;
    } catch {
      to = "disconnected";
    }
    if (phone && phone !== n.phone) await withSystem(companyId, (tx) => recordLinkedPhone(tx, n.id, phone!), db);
    if (to === n.status) continue;
    changes.push({ id: n.id, from: n.status, to });
    let turned: "number.disconnected" | "number.connected" | null = null as "number.disconnected" | "number.connected" | null;
    await withSystem(companyId, async (tx) => {
      await tx.update(s.whatsappNumber).set({ status: to, lastStatusAt: new Date() }).where(eq(s.whatsappNumber.id, n.id));
      const wentDown = n.status === "connected" && to !== "connected";
      const cameBack = n.status !== "connected" && to === "connected";
      if (!wentDown && !cameBack) return;
      turned = wentDown ? "number.disconnected" : "number.connected";
      const admins = await tx.select({ id: s.user.id }).from(s.user).where(and(eq(s.user.role, "admin"), eq(s.user.active, true)));
      if (admins.length)
        await tx.insert(s.notification).values(
          admins.map((a) => ({
            userId: a.id,
            kind: wentDown ? "number_disconnected" : "number_reconnected",
            title: wentDown ? `انفصل رقم الواتساب ${n.label}` : `عاد رقم الواتساب ${n.label} للعمل`,
            link: "/settings/numbers",
          })),
        );
    }, db);
    if (turned) await companyEvent(turned, companyId, { number: { id: n.id, label: n.label, phone: phone ?? n.phone } }, db).catch((e) => console.error("platform event failed", e));
  }
  return changes;
}
