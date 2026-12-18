import {
  fetchStocks as fetchStocksWith,
  fetchTransactions as fetchTransactionsWith,
  type TransactionFilters,
} from '@dcafolio/data';
import { useQuery } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query-client';
import { supabase } from '@/lib/supabase';

export type { TransactionFilters };

/** The shared query, read through the app's signed-in client. */
export function fetchTransactions(filters: TransactionFilters = {}) {
  return fetchTransactionsWith(supabase, filters);
}

export function useTransactions(filters: TransactionFilters = {}) {
  return useQuery({
    queryKey: queryKeys.transactionList(filters),
    queryFn: () => fetchTransactions(filters),
  });
}

export function fetchStocks() {
  return fetchStocksWith(supabase);
}

export function useStocks() {
  return useQuery({
    queryKey: queryKeys.stocks,
    queryFn: fetchStocks,
    // The stock master is reference data; it changes by migration, not by use.
    staleTime: 60 * 60 * 1000,
  });
}
