/** Background worker: connection monitoring (more jobs join here: automations, campaigns). */
import { messaging } from "@/lib/messaging";
import { checkConnections } from "@/lib/monitor/connections";
import { archiveInactive } from "@/lib/work/service";
import { activeCompanyIds } from "@/lib/tenancy";

const EVERY_MS = 30_000;

async function tick() {
  try {
    const changes = await checkConnections(messaging());
    for (const c of changes) console.log(`number ${c.id}: ${c.from} -> ${c.to}`);
  } catch (e) {
    console.error("connection check failed", e);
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
