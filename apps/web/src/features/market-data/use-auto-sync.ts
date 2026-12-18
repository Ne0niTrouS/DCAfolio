import { useEffect, useEffectEvent, useRef } from 'react';

import { readMarker, shouldAutoSync } from './sync-marker';

export {
  AUTO_SYNC_INTERVAL_MINUTES,
  AUTO_SYNC_STORAGE_KEY,
  shouldAutoSync,
} from './sync-marker';

/**
 * Starts a price sync each time the dashboard is opened, at most once per
 * interval.
 *
 * `start` is the page's own sync, the one its Sync button runs, so the status
 * strip shows this sync and its outcome as if the button had been pressed.
 *
 * The marker in `localStorage` is shared with the Sync button and survives a
 * reload, so moving away and back, or reloading, within five minutes asks
 * nothing; the server's own cooldown still stands behind it. The result lands
 * in the shared price cache, which is what every screen already reads.
 */
export function useAutoSyncOnVisit(start: () => void): void {
  const started = useRef(false);
  // Reads the latest `start` without making the visit depend on it.
  const begin = useEffectEvent(start);

  useEffect(() => {
    // StrictMode runs effects twice on mount; one visit is one attempt.
    if (started.current) return;
    started.current = true;

    if (!shouldAutoSync(readMarker(), new Date())) return;
    begin();
  }, []);
}
