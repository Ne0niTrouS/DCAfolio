import { useQuery } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query-client';
import { supabase } from '@/lib/supabase';

export type SyncLogStatus = 'running' | 'success' | 'partial' | 'failed';

export type SyncLog = {
  id: string;
  /** The sources a run asked, joined with `+`, e.g. `yahoo+huasengheng`. */
  provider: string;
  startedAt: string;
  completedAt: string | null;
  status: SyncLogStatus;
  totalAssets: number;
  successCount: number;
  failedCount: number;
  /** Written by the function in English, e.g. `PTT: no quote`. Log data, not UI text. */
  errorMessage: string | null;
};

type SyncLogRow = {
  id: string;
  provider: string;
  started_at: string;
  completed_at: string | null;
  status: SyncLogStatus;
  total_assets: number;
  success_count: number;
  failed_count: number;
  error_message: string | null;
};

export async function fetchSyncLogs(limit = 5): Promise<SyncLog[]> {
  const { data, error } = await supabase
    .from('price_sync_logs')
    .select(
      'id, provider, started_at, completed_at, status, total_assets, success_count, failed_count, error_message',
    )
    .order('started_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data as unknown as SyncLogRow[]).map((row) => ({
    id: row.id,
    provider: row.provider,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    status: row.status,
    totalAssets: row.total_assets,
    successCount: row.success_count,
    failedCount: row.failed_count,
    errorMessage: row.error_message,
  }));
}

/** Keyed under the market-price queries, so a sync refreshes it. */
export function useSyncLogs() {
  return useQuery({
    queryKey: [...queryKeys.marketPrices, 'sync-logs'],
    queryFn: () => fetchSyncLogs(),
  });
}
