import type { DividendWithStock } from '@dcafolio/shared';
import { useQuery } from '@tanstack/react-query';

import { mapStock, type StockRow } from '@/features/transactions/mappers';
import type { TransactionFilters } from '@/features/transactions/queries';
import { fetchAll } from '@/lib/fetch-all';
import { queryKeys } from '@/lib/query-client';
import { supabase } from '@/lib/supabase';

/** The amount is cast to text so no precision is lost in JSON. */
const DIVIDEND_SELECT = `
  id,
  user_id,
  stock_id,
  pay_date,
  amount::text,
  note,
  created_at,
  updated_at,
  stocks ( id, symbol, name_th, market, asset_class, unit, is_active )
`;

export type DividendRow = {
  id: string;
  user_id: string;
  stock_id: string;
  pay_date: string;
  amount: string | number;
  note: string | null;
  created_at: string;
  updated_at: string;
  stocks: StockRow | null;
};

export function mapDividend(row: DividendRow): DividendWithStock | null {
  // A dividend always names an asset (the foreign key forbids otherwise); a row
  // without one is a malformed response, and skipping it beats inventing one.
  if (!row.stocks) return null;
  return {
    id: row.id,
    userId: row.user_id,
    stockId: row.stock_id,
    payDate: row.pay_date,
    amount: typeof row.amount === 'string' ? row.amount : String(row.amount),
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    stock: mapStock(row.stocks),
  };
}

/** The same narrowing as purchases, applied to the pay date. */
export async function fetchDividends(
  filters: TransactionFilters = {},
): Promise<DividendWithStock[]> {
  const rows = await fetchAll((from, to) => {
    let query = supabase.from('dividends').select(DIVIDEND_SELECT);

    // RLS already scopes rows to the signed-in user; these are only user filters.
    if (filters.stockId) query = query.eq('stock_id', filters.stockId);
    if (filters.from) query = query.gte('pay_date', filters.from);
    if (filters.to) query = query.lte('pay_date', filters.to);

    return query
      .order('pay_date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to);
  });

  return (rows as unknown as DividendRow[])
    .map(mapDividend)
    .filter((dividend): dividend is DividendWithStock => dividend !== null);
}

export function useDividends() {
  return useQuery({ queryKey: queryKeys.dividends, queryFn: () => fetchDividends() });
}
