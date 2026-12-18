/**
 * The browser's record of the last price sync attempt.
 *
 * Shared by the Sync button and the sync that runs when the dashboard opens,
 * so neither asks the server again within the interval the server would
 * refuse anyway.
 */

/** Where the last sync attempt, automatic or pressed, is remembered, per browser. */
export const AUTO_SYNC_STORAGE_KEY = 'dcafolio.lastAutoSync';

/**
 * How long an automatic sync stands for.
 *
 * Matches the server's own cooldown: asking again sooner cannot produce a new
 * price, it can only produce a `skipped` reply.
 */
export const AUTO_SYNC_INTERVAL_MINUTES = 5;

/**
 * Whether enough time has passed to sync again automatically.
 *
 * Deliberately counts from the last *attempt*, not the last success. Counting
 * successes would mean a provider outage plus a page-reload loop hammering the
 * provider unattended, which is exactly what nobody would be there to notice.
 */
export function shouldAutoSync(
  lastAttempt: string | null,
  now: Date,
  intervalMinutes: number = AUTO_SYNC_INTERVAL_MINUTES,
): boolean {
  if (!lastAttempt) return true;

  const at = new Date(lastAttempt).getTime();
  if (!Number.isFinite(at)) return true;

  const minutes = (now.getTime() - at) / 60_000;
  // A marker written in the future means a clock disagreement, not a fresh sync.
  return minutes < 0 || minutes >= intervalMinutes;
}

export function readMarker(): string | null {
  try {
    return localStorage.getItem(AUTO_SYNC_STORAGE_KEY);
  } catch {
    // Private mode, or site data blocked. Syncing every load is worse than not
    // syncing at all, so treat an unreadable marker as "already done".
    return new Date().toISOString();
  }
}

/** Records a sync attempt, automatic or pressed, as the start of the next wait. */
export function recordSyncAttempt(at: Date = new Date()): void {
  writeMarker(at.toISOString());
}

function writeMarker(value: string): void {
  try {
    localStorage.setItem(AUTO_SYNC_STORAGE_KEY, value);
  } catch {
    // Nothing to do: the server cooldown is still in force.
  }
}
