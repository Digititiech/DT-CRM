/**
 * Is a linked number really being read? The worker reads each number every 5 minutes and every arriving message
 * counts too; past this limit the number is shown as late, never as plain "connected". No imports: shared with pages.
 */
export const SYNC_LATE_MINUTES = 15;
export type SyncState = "ok" | "late" | "down";

export function syncState(n: { status: string; lastSyncAt: Date | null; lastStatusAt: Date | null }, now = new Date()): SyncState {
  if (n.status !== "connected") return "down";
  // Just linked: counted from the link until the first reading.
  const at = n.lastSyncAt ?? n.lastStatusAt;
  return at && now.getTime() - at.getTime() <= SYNC_LATE_MINUTES * 60_000 ? "ok" : "late";
}

/** From when the next catch-up reads: the usual window, or back to the last reading after a longer gap (6 hours at most). */
export function catchUpSince(usual: Date, lastSyncAt: Date | null, now = new Date()): Date {
  if (!lastSyncAt) return usual;
  return new Date(Math.max(now.getTime() - 6 * 3600_000, Math.min(usual.getTime(), lastSyncAt.getTime() - 60_000)));
}
