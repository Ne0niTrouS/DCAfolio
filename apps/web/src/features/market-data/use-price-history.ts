import { useQuery } from '@tanstack/react-query';

import type { PriceHistoryRow } from '@/features/portfolio/value-history';
import { queryKeys } from '@/lib/query-client';
import { supabase } from '@/lib/supabase';

export async function fetchPriceHistory(
  stockIds: readonly string[],
): Promise<PriceHistoryRow[]> {
  const { data, error } = await supabase
    .from('market_prices')
    .select('stock_id, price_date, price::text, provider, captured_at')
    .in('stock_id', [...stockIds])
    .order('price_date', { ascending: true });

  if (error) throw error;
  return data as unknown as PriceHistoryRow[];
}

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
    queryFn: () => fetchPriceHistory(ids),
    enabled: ids.length > 0,
  });
}
