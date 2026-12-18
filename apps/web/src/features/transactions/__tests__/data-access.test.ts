import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createSupabaseMock, type RecordedCall } from '@/test/supabase-mock';

const state = vi.hoisted(() => ({
  mock: null as ReturnType<typeof createSupabaseMock> | null,
}));

vi.mock('@/lib/supabase', () => ({
  get supabase() {
    return state.mock!.supabase;
  },
}));

const { fetchStocks, fetchTransactions } = await import('../queries');
const { createTransaction, deleteTransaction, updateTransaction } =
  await import('../mutations');

function useMock(result: { data?: unknown; error?: unknown } = {}) {
  state.mock = createSupabaseMock(result);
  return state.mock;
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

describe('mutations', () => {
  const input = {
    purchaseDate: '2026-08-09',
    stockId: 'stock-cpall',
    investedAmount: '12500',
    shares: '200',
  };

  it('never sends a client-chosen user_id on insert', async () => {
    const mock = useMock({ data: null });

    await createTransaction(input);

    const call = lastCall(mock.calls);
    expect(call.operation).toBe('insert');
    expect(call.payload).toEqual({
      stock_id: 'stock-cpall',
      purchase_date: '2026-08-09',
      invested_amount: '12500',
      shares: '200',
    });
    expect(call.payload).not.toHaveProperty('user_id');
  });

  it('updates only the addressed transaction', async () => {
    const mock = useMock({ data: null });

    await updateTransaction('tx-1', { ...input, investedAmount: '13000' });

    const call = lastCall(mock.calls);
    expect(call.operation).toBe('update');
    expect(call.filters).toEqual([{ method: 'eq', args: ['id', 'tx-1'] }]);
    expect(call.payload).toMatchObject({ invested_amount: '13000' });
  });

  it('deletes only the addressed transaction', async () => {
    const mock = useMock({ data: null });

    await deleteTransaction('tx-1');

    const call = lastCall(mock.calls);
    expect(call.operation).toBe('delete');
    expect(call.filters).toEqual([{ method: 'eq', args: ['id', 'tx-1'] }]);
  });

  it('propagates a write failure', async () => {
    useMock({ error: new Error('new row violates row-level security policy') });

    await expect(createTransaction(input)).rejects.toThrow(/row-level security/);
  });
});

describe('fetchTransactions in the web app', () => {
  it('reads through the app client', async () => {
    const mock = useMock({ data: [ROW] });

    const transactions = await fetchTransactions({ stockId: 'stock-cpall' });

    expect(transactions[0]?.id).toBe('tx-1');
    expect(lastCall(mock.calls).filters).toEqual([
      { method: 'eq', args: ['stock_id', 'stock-cpall'] },
    ]);
  });

  it('lists stocks through the app client', async () => {
    const mock = useMock({ data: [] });

    await fetchStocks();

    expect(lastCall(mock.calls).table).toBe('stocks');
  });
});
