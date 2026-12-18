import { fetchPriceHistory } from '@dcafolio/data';
import { useQuery } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query-client';
import { supabase } from '@/lib/supabase';

/**
 * Every stored price of the assets held, for the value-over-time chart.
 *
 * Keyed under the market-price queries, so a sync or a manual price that
 * refreshes the latest prices refreshes this as well.
 */
export function usePriceHistory(stockIds: readonly string[]) {
  const ids = [...stockIds].sort();
  return useQuery({
    queryKey: [...queryKeys.marketPrices, 'history', ids],
    queryFn: () => fetchPriceHistory(supabase, ids),
    enabled: ids.length > 0,
  });
}
