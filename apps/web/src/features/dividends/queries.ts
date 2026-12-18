import { fetchDividends as fetchDividendsWith, type TransactionFilters } from '@dcafolio/data';
import { useQuery } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query-client';
import { supabase } from '@/lib/supabase';

/** The same narrowing as purchases, applied to the pay date. */
export function fetchDividends(filters: TransactionFilters = {}) {
  return fetchDividendsWith(supabase, filters);
}

export function useDividends() {
  return useQuery({ queryKey: queryKeys.dividends, queryFn: () => fetchDividends() });
}
