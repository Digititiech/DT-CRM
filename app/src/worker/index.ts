/** Background worker: connection monitoring (more jobs join here: automations, campaigns). */
import { messaging } from "@/lib/messaging";
import { checkConnections } from "@/lib/monitor/connections";

const EVERY_MS = 30_000;

async function tick() {
  try {
    const changes = await checkConnections(messaging());
    for (const c of changes) console.log(`number ${c.id}: ${c.from} -> ${c.to}`);
  } catch (e) {
    console.error("connection check failed", e);
  }
}

console.log("worker started");
void tick();
setInterval(tick, EVERY_MS);
