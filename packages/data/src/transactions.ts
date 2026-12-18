import type { Stock, TransactionWithStock } from '@dcafolio/shared';

import type { DataClient } from './client';
import { fetchAll } from './fetch-all';
import { mapStock, mapTransaction, type StockRow, type TransactionRow } from './mappers';

/** Money and share columns are cast to text so no precision is lost in JSON. */
const TRANSACTION_SELECT = `
  id,
  user_id,
  stock_id,
  purchase_date,
  invested_amount::text,
  shares::text,
  created_at,
  updated_at,
  stocks ( id, symbol, name_th, market, asset_class, unit, is_active )
`;

const STOCK_SELECT = 'id, symbol, name_th, market, asset_class, unit, is_active';

export type TransactionFilters = {
  stockId?: string | undefined;
  /** Inclusive ISO date bounds. */
  from?: string | undefined;
  to?: string | undefined;
};

export async function fetchTransactions(
  client: DataClient,
  filters: TransactionFilters = {},
): Promise<TransactionWithStock[]> {
  const rows = await fetchAll((from, to) => {
    let query = client.from('transactions').select(TRANSACTION_SELECT);

    // RLS already scopes rows to the signed-in user; these are only user filters.
    if (filters.stockId) query = query.eq('stock_id', filters.stockId);
    if (filters.from) query = query.gte('purchase_date', filters.from);
    if (filters.to) query = query.lte('purchase_date', filters.to);

    return query
      .order('purchase_date', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to);
  });

  return (rows as unknown as TransactionRow[]).map(mapTransaction);
}

export async function fetchStocks(client: DataClient): Promise<Stock[]> {
  const rows = await fetchAll((from, to) =>
    client
      .from('stocks')
      .select(STOCK_SELECT)
      .eq('is_active', true)
      .order('symbol')
      .order('id', { ascending: true })
      .range(from, to),
  );
  return (rows as unknown as StockRow[]).map(mapStock);
}
