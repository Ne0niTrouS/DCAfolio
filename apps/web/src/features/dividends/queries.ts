import type { DividendWithStock } from '@dcafolio/shared';
import { useQuery } from '@tanstack/react-query';

import { mapStock, type StockRow } from '@/features/transactions/mappers';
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

export async function fetchDividends(): Promise<DividendWithStock[]> {
  // RLS scopes the rows to the signed-in user; nothing is filtered here.
  const { data, error } = await supabase
    .from('dividends')
    .select(DIVIDEND_SELECT)
    .order('pay_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data as unknown as DividendRow[])
    .map(mapDividend)
    .filter((dividend): dividend is DividendWithStock => dividend !== null);
}

export function useDividends() {
  return useQuery({ queryKey: queryKeys.dividends, queryFn: fetchDividends });
}
