/** Background worker: connection monitoring (more jobs join here: automations, campaigns). */
import { sendReceipts } from "@/lib/inbox/reads";
import { announceChanges } from "@/lib/indexnow";
import { messaging } from "@/lib/messaging";
import { checkConnections } from "@/lib/monitor/connections";
import { archiveInactive } from "@/lib/work/service";
import { activeCompanyIds } from "@/lib/tenancy";
import { sendDueScheduled } from "@/lib/inbox/service";
import { sendTaskReminders } from "@/lib/tasks/service";
import { processAutomations } from "@/lib/automation/engine";
import { processFlows, pruneRuns } from "@/lib/flows/run";
import { processCampaigns } from "@/lib/campaigns/service";
import { requeueInterruptedImports, runNextImport } from "@/lib/platform/imports";
import { withSystem } from "@/db/client";
import { deliverPush } from "@/lib/push/service";
import { purgeArchivedCompanies } from "@/lib/delete/service";
import { collectPlatformEvents, deliverPlatformWebhooks, prunePlatformApi } from "@/lib/platform-api/events";
import { sweepSubscriptions } from "@/lib/platform/plans";
import { deliverWebhooks, pruneDeliveries } from "@/lib/integrations/service";
import { expireQuotes, markOverdue } from "@/lib/finance/service";
import { resumeDuePauses } from "@/lib/platform/lifecycle";
import { getCompanySettings } from "@/lib/settings/company";
import { catchUpSince } from "@/lib/inbox/sync";
import { catchUpNumber, numbersNeedingHistory, syncNumberHistory } from "@/lib/inbox/history";

const EVERY_MS = 30_000; // connection checks and scheduled messages

async function tick() {
  try {
    const changes = await checkConnections(messaging());
    for (const c of changes) console.log(`number ${c.id}: ${c.from} -> ${c.to}`);
  } catch (e) {
    console.error("connection check failed", e);
  }
  try {
    await purgeArchivedCompanies();
    await collectPlatformEvents();
    const pw = await deliverPlatformWebhooks();
    if (pw) console.log(`${pw} platform events delivered`);
    const sus = await sweepSubscriptions();
    if (sus) console.log(`${sus} companies suspended (trial ended or unpaid past grace)`);
    const res = await resumeDuePauses();
    const { sweepHouse } = await import("@/lib/platform/house");
    const { getPlatformConfig } = await import("@/lib/platform/config");
    const { getPlans, PLAN_KEYS } = await import("@/lib/platform/plans");
    const [cfg, plans] = await Promise.all([getPlatformConfig(), getPlans()]);
    const ren = await sweepHouse(undefined, new Date(), { noticeDays: cfg.billing.renewNoticeDays, freePlans: PLAN_KEYS.filter((k) => plans[k].billing === "free") });
    if (ren) console.log(`${ren} renewal cards opened in the platform CRM`);
    const { autoResetDemo } = await import("@/lib/platform/demo");
    if (await autoResetDemo()) console.log("demo account reset with fresh sample data");
    if (res) console.log(`${res} paused companies resumed on their date`);
    for (const companyId of await activeCompanyIds()) {
      const n = await sendDueScheduled(companyId);
      if (n) console.log(`company ${companyId}: sent ${n} scheduled messages`);
      const cq = await processCampaigns(companyId);
      if (cq) console.log(`company ${companyId}: ${cq} campaign messages queued`);
      await markOverdue(companyId);
      const a = await processAutomations(companyId);
      if (a) console.log(`company ${companyId}: ${a} automation jobs`);
      const f = await processFlows(companyId);
      if (f) console.log(`company ${companyId}: ${f} flow steps`);
      const w = await deliverWebhooks(companyId);
      if (w) console.log(`company ${companyId}: ${w} webhooks delivered`);
      const r = await sendTaskReminders(companyId);
      if (r) console.log(`company ${companyId}: ${r} task reminders`);
    }
  } catch (e) {
    console.error("scheduled send failed", e);
  }
}

/** Phone push: every few seconds so alerts arrive quickly. */
async function pushLoop() {
  for (;;) {
    try {
      for (const companyId of await activeCompanyIds()) {
        await sendReceipts(companyId).catch((e) => console.error("read receipts failed", e instanceof Error ? e.message : e));
        const n = await deliverPush(companyId);
        if (n) console.log(`company ${companyId}: ${n} push notifications`);
      }
    } catch (e) {
      console.error("push failed", e);
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
}

async function nightly() {
  try {
    const told = await announceChanges().catch((e) => (console.error("search engines were not told:", e instanceof Error ? e.message : e), 0));
    if (told) console.log(`search engines told about ${told} pages`);
    await prunePlatformApi();
    for (const companyId of await activeCompanyIds()) {
      await pruneDeliveries(companyId).catch(() => null);
      await expireQuotes(companyId).catch(() => null);
      await pruneRuns(companyId).catch(() => null);
      const c = (await withSystem(companyId, (tx) => getCompanySettings(tx))).customers;
      if (!c.autoArchive) continue;
      const n = await archiveInactive({ kind: "system", companyId }, c.archiveDays);
      if (n) console.log(`company ${companyId}: archived ${n} inactive work items (${c.archiveDays} days)`);
    }
  } catch (e) {
    console.error("archive failed", e);
  }
}

/** GoHighLevel imports: long jobs, one at a time, outside the 30-second tick. */
async function imports() {
  const back = await requeueInterruptedImports().catch((e) => (console.error("requeue failed", e), 0));
  if (back) console.log(`requeued ${back} interrupted import(s)`);
  for (;;) {
    try {
      const id = await runNextImport();
      if (id) {
        console.log(`import ${id} finished`);
        continue;
      }
    } catch (e) {
      console.error("import runner failed", e);
    }
    await new Promise((r) => setTimeout(r, 10_000));
  }
}

/** Chat history from linked phones: one number at a time, outside the tick. */
async function history() {
  for (;;) {
    try {
      for (const companyId of await activeCompanyIds())
        for (const n of await numbersNeedingHistory(companyId)) {
          const c = await syncNumberHistory(companyId, n.id, messaging(), undefined, (m) => console.log(m));
          console.log(`history ${n.id}: ${c.chats} chats, ${c.stored} new of ${c.messages} messages, ${c.skippedChats} chats skipped`);
        }
    } catch (e) {
      console.error("history sync failed", e);
    }
    await new Promise((r) => setTimeout(r, 60_000));
  }
}

/**
 * Missed messages: a deploy restarts the app, and WhatsApp's webhook gives up
 * after ~3 s. Right after start, and every 5 minutes, read the chats that moved
 * recently and store whatever never arrived (matched by WhatsApp id).
 */
async function catchUp() {
  const started = Date.now();
  for (let first = true; ; first = false) {
    await new Promise((r) => setTimeout(r, first ? 20_000 : 5 * 60_000));
    const since = new Date(first ? started - 30 * 60_000 : Date.now() - 15 * 60_000);
    try {
      const { isDemoCompany } = await import("@/lib/platform/demo");
      const s = await import("@/db/schema");
      for (const companyId of await activeCompanyIds()) {
        if (await isDemoCompany(companyId)) {
          // Sample numbers have no phone behind them: nothing to read, and nothing to warn a visitor about.
          await withSystem(companyId, (tx) => tx.update(s.whatsappNumber).set({ lastSyncAt: new Date() }));
          continue;
        }
        const nums = await withSystem(companyId, (tx) => tx.select({ id: s.whatsappNumber.id, at: s.whatsappNumber.lastSyncAt }).from(s.whatsappNumber));
        for (const n of nums) {
          try {
            const got = await catchUpNumber(companyId, n.id, messaging(), catchUpSince(since, n.at));
            if (got) console.log(`catch-up ${n.id}: ${got} missed messages stored`);
          } catch (e) {
            console.error(`catch-up ${n.id} failed`, e instanceof Error ? e.message : e);
          }
        }
      }
    } catch (e) {
      console.error("catch-up failed", e);
    }
  }
}

/** Email accounts (platform CRM): read new mail every minute. */
async function pollEmail() {
  for (;;) {
    await new Promise((r) => setTimeout(r, 60_000));
    try {
      const { emailAccountsToPoll, pollEmailAccount } = await import("@/lib/email/service");
      for (const a of await emailAccountsToPoll()) {
        try {
          const got = await pollEmailAccount(a.company_id, a.number_id);
          if (got) console.log(`email ${a.number_id}: ${got} new`);
        } catch (e) {
          console.error(`email ${a.number_id} failed`, e instanceof Error ? e.message : e);
        }
      }
    } catch (e) {
      console.error("email poll failed", e);
    }
  }
}

console.log("worker started");
// State of each number (no personal data), to check links after a deploy.
void (async () => {
  try {
    const s = await import("@/db/schema");
    for (const companyId of await activeCompanyIds()) {
      const rows = await withSystem(companyId, (tx) => tx.select().from(s.whatsappNumber));
      for (const n of rows)
        console.log(`number ${n.id} "${n.label}": status=${n.status} device=${n.deviceId ? "yes" : "no"} phone=${n.phone ? (n.phone === "000000000000" ? "archive" : "yes") : "no"} history=${n.historySyncedAt ? n.historySyncedAt.toISOString() : "never"}`);
    }
    const devices = await messaging().listDevices();
    console.log(`provider devices: ${devices.map((d) => `${d.deviceId}(phone=${d.phone ? "yes" : "no"})`).join(", ") || "none"}`);
  } catch (e) {
    console.error("startup report failed", e);
  }
})();
void imports();
void history();
void catchUp();
void pollEmail();
void (async () => {
  for (;;) {
    await new Promise((r) => setTimeout(r, 60_000));
    try {
      const { backupTick } = await import("@/lib/backup/service");
      const stamp = await backupTick();
      if (stamp) console.log(`backup ${stamp} stored in Google Drive`);
    } catch (e) {
      console.error("backup upload failed", e instanceof Error ? e.message : e);
    }
  }
})();
void pushLoop();
void nightly();
// The privacy check on the real data: a few minutes after every release, then daily.
void (async () => {
  await new Promise((r) => setTimeout(r, 180_000));
  for (;;) {
    try {
      const { runPrivacyCheck } = await import("@/lib/privacy/check");
      const r = await runPrivacyCheck();
      if (r) console.log(`privacy check: ${r.people} people in ${r.companies} companies, ${r.leaks.length} differences, ${r.failed.length} failed (${Math.round(r.ms / 1000)} s)`);
    } catch (e) {
      console.error("privacy check did not run", e instanceof Error ? e.message : e);
    }
    await new Promise((r) => setTimeout(r, 24 * 3600_000));
  }
})();
setInterval(nightly, 24 * 60 * 60 * 1000);
void tick();
setInterval(tick, EVERY_MS);
