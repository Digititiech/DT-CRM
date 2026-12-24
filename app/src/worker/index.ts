/** Background worker: connection monitoring (more jobs join here: automations, campaigns). */
import { messaging } from "@/lib/messaging";
import { checkConnections } from "@/lib/monitor/connections";
import { archiveInactive } from "@/lib/work/service";
import { activeCompanyIds } from "@/lib/tenancy";
import { sendDueScheduled } from "@/lib/inbox/service";
import { sendTaskReminders } from "@/lib/tasks/service";

const EVERY_MS = 30_000; // connection checks and scheduled messages

async function tick() {
  try {
    const changes = await checkConnections(messaging());
    for (const c of changes) console.log(`number ${c.id}: ${c.from} -> ${c.to}`);
  } catch (e) {
    console.error("connection check failed", e);
  }
  try {
    for (const companyId of await activeCompanyIds()) {
      const n = await sendDueScheduled(companyId);
      if (n) console.log(`company ${companyId}: sent ${n} scheduled messages`);
      const r = await sendTaskReminders(companyId);
      if (r) console.log(`company ${companyId}: ${r} task reminders`);
    }
  } catch (e) {
    console.error("scheduled send failed", e);
  }
}

async function nightly() {
  try {
    for (const companyId of await activeCompanyIds()) {
      const n = await archiveInactive({ kind: "system", companyId }, Number(process.env.ARCHIVE_AFTER_DAYS ?? 90));
      if (n) console.log(`company ${companyId}: archived ${n} inactive work items`);
    }
  } catch (e) {
    console.error("archive failed", e);
  }
}

console.log("worker started");
void nightly();
setInterval(nightly, 24 * 60 * 60 * 1000);
void tick();
setInterval(tick, EVERY_MS);
