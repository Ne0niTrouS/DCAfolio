import { beforeEach, describe, expect, it } from 'vitest';

import type { DataClient } from '../client';
import { mapTransaction } from '../mappers';
import { createSupabaseMock, type RecordedCall } from '../testing/supabase-mock';
import { fetchStocks, fetchTransactions } from '../transactions';

let mock: ReturnType<typeof createSupabaseMock>;

function useMock(result: { data?: unknown; error?: unknown } = {}) {
  mock = createSupabaseMock(result);
  return mock;
}

function client(): DataClient {
  return mock.supabase as unknown as DataClient;
}

function lastCall(calls: RecordedCall[]): RecordedCall {
  return calls[calls.length - 1]!;
}

const ROW = {
  id: 'tx-1',
  user_id: 'user-1',
  stock_id: 'stock-cpall',
  purchase_date: '2026-08-09',
  invested_amount: '12500.00',
  shares: '200.0000',
  created_at: '2026-08-09T10:00:00.000Z',
  updated_at: '2026-08-09T10:00:00.000Z',
  stocks: {
    id: 'stock-cpall',
    symbol: 'CPALL',
    name_th: 'บริษัท ซีพี ออลล์ จำกัด (มหาชน)',
    market: 'SET',
    asset_class: 'thai_stock',
    unit: 'share',
    is_active: true,
  },
};

beforeEach(() => {
  useMock({ data: [ROW] });
});

describe('mapTransaction', () => {
  it('keeps money and shares as decimal strings', () => {
    const transaction = mapTransaction(ROW);

    expect(transaction.investedAmount).toBe('12500.00');
    expect(transaction.shares).toBe('200.0000');
    expect(transaction.stock.symbol).toBe('CPALL');
    expect(transaction.stock.nameTh).toContain('ซีพี ออลล์');
  });

  it('normalises a numeric response without losing the value', () => {
    const transaction = mapTransaction({ ...ROW, invested_amount: 12500, shares: 200 });

    expect(transaction.investedAmount).toBe('12500');
    expect(transaction.shares).toBe('200');
  });

  it('degrades rather than crashing when the stock join is empty', () => {
    const transaction = mapTransaction({ ...ROW, stocks: null });

    expect(transaction.stock.id).toBe('stock-cpall');
    expect(transaction.stock.symbol).toBe('—');
  });
});

describe('fetchTransactions', () => {
  it('casts money and share columns to text so precision survives JSON', async () => {
    const mock = useMock({ data: [ROW] });

    await fetchTransactions(client());

    expect(lastCall(mock.calls).select).toContain('invested_amount::text');
    expect(lastCall(mock.calls).select).toContain('shares::text');
  });

  it('returns the newest purchase first', async () => {
    const mock = useMock({ data: [ROW] });

    await fetchTransactions(client());

    expect(lastCall(mock.calls).order[0]).toEqual({
      column: 'purchase_date',
      options: { ascending: false },
    });
  });

  it('applies the stock and date filters when given', async () => {
    const mock = useMock({ data: [] });

    await fetchTransactions(client(), {
      stockId: 'stock-cpall',
      from: '2026-08-01',
      to: '2026-08-31',
    });

    expect(lastCall(mock.calls).filters).toEqual([
      { method: 'eq', args: ['stock_id', 'stock-cpall'] },
      { method: 'gte', args: ['purchase_date', '2026-08-01'] },
      { method: 'lte', args: ['purchase_date', '2026-08-31'] },
    ]);
  });

  it('applies no filters when none are given', async () => {
    const mock = useMock({ data: [] });

    await fetchTransactions(client());

    expect(lastCall(mock.calls).filters).toEqual([]);
  });

  it('surfaces a query error instead of returning empty data', async () => {
    useMock({ data: null, error: new Error('permission denied for table transactions') });

    await expect(fetchTransactions(client())).rejects.toThrow(/permission denied/);
  });
});

describe('fetchStocks', () => {
  it('lists only active stocks, ordered by symbol', async () => {
    const mock = useMock({ data: [] });

    await fetchStocks(client());

    const call = lastCall(mock.calls);
    expect(call.table).toBe('stocks');
    expect(call.filters).toEqual([{ method: 'eq', args: ['is_active', true] }]);
    expect(call.order[0]?.column).toBe('symbol');
  });
});

describe('reading more rows than one page holds', () => {
  it('fetches every transaction, not only the first 1,000', async () => {
    const rows = Array.from({ length: 2345 }, (_, index) => ({ ...ROW, id: `tx-${index}` }));
    const mock = useMock({ data: rows });

    const transactions = await fetchTransactions(client());

    expect(transactions).toHaveLength(2345);
    expect(mock.calls.map((call) => call.range)).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it('orders by id last, so no row repeats or goes missing between pages', async () => {
    const mock = useMock({ data: [ROW] });
    await fetchTransactions(client());

    expect(lastCall(mock.calls).order.at(-1)).toEqual({
      column: 'id',
      options: { ascending: true },
    });
  });
});

describe('the client', () => {
  it('reads through the client it is given, not a global one', async () => {
    const given = createSupabaseMock({ data: [] });
    useMock({ data: [] });

    await fetchTransactions(given.supabase as unknown as DataClient, {
      stockId: 'stock-cpall',
    });

    expect(given.calls[0]).toMatchObject({
      table: 'transactions',
      filters: [{ method: 'eq', args: ['stock_id', 'stock-cpall'] }],
    });
    expect(mock.calls).toEqual([]);
  });
});
