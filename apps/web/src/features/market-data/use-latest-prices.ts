import { fetchLatestPrices } from '@dcafolio/data';
import { useQuery } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query-client';
import { supabase } from '@/lib/supabase';

/**
 * The browser never calls a market-data provider directly: it reads the cache
 * the Edge Function writes. That keeps API secrets server-side and keeps the
 * dashboard working when the provider is down.
 */
export function useLatestPrices() {
  return useQuery({
    queryKey: queryKeys.marketPrices,
    queryFn: () => fetchLatestPrices(supabase),
    staleTime: 60_000,
  });
}
