import { useQuery } from '@tanstack/react-query';

import type { PriceHistoryRow } from '@/features/portfolio/value-history';
import { fetchAll } from '@/lib/fetch-all';
import { queryKeys } from '@/lib/query-client';
import { supabase } from '@/lib/supabase';

export async function fetchPriceHistory(
  stockIds: readonly string[],
): Promise<PriceHistoryRow[]> {
  // One row per asset per day reaches 1,000 within months, and the newest rows
  // are the ones a single page would drop.
  const rows = await fetchAll((from, to) =>
    supabase
      .from('market_prices')
      .select('stock_id, price_date, price::text, provider, captured_at')
      .in('stock_id', [...stockIds])
      .order('price_date', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  return rows as unknown as PriceHistoryRow[];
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
