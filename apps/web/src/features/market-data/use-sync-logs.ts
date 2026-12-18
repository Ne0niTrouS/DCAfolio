import { fetchSyncLogs } from '@dcafolio/data';
import { useQuery } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query-client';
import { supabase } from '@/lib/supabase';

export type { SyncLog, SyncLogStatus } from '@dcafolio/data';

/** Keyed under the market-price queries, so a sync refreshes it. */
export function useSyncLogs() {
  return useQuery({
    queryKey: [...queryKeys.marketPrices, 'sync-logs'],
    queryFn: () => fetchSyncLogs(supabase),
  });
}
