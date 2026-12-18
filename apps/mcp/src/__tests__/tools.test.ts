import { computePortfolio } from '@dcafolio/calculation';
import {
  fetchDividends,
  fetchLatestPrices,
  fetchTransactions,
  toPositionInputs,
  type DataClient,
} from '@dcafolio/data';
import { createSupabaseMock, type RecordedCall } from '@dcafolio/data/testing';
import { describe, expect, it } from 'vitest';

import { resolveSymbol, ToolInputError } from '../symbols';
import {
  getAllocation,
  getPortfolioSummary,
  getPortfolioValueHistory,
  getPriceHistory,
  getSyncStatus,
  listDividends,
  listHoldings,
  listTransactions,
  type ToolContext,
} from '../tools';

// Thursday 20 August 2026, 17:00 in Bangkok.
const NOW = new Date('2026-08-20T10:00:00.000Z');

const CPALL_STOCK = {
  id: 'stock-cpall',
  symbol: 'CPALL',
  name_th: 'ซีพี ออลล์',
  market: 'SET',
  asset_class: 'thai_stock',
  unit: 'share',
  is_active: true,
};
const GOLD_STOCK = {
  id: 'stock-gold',
  symbol: 'GOLD96.5',
  name_th: 'ทองคำแท่ง 96.5%',
  market: 'GOLD',
  asset_class: 'gold',
  unit: 'baht_weight',
  is_active: true,
};

function purchase(
  id: string,
  stock: typeof CPALL_STOCK,
  date: string,
  amount: string,
  qty: string,
) {
  return {
    id,
    user_id: 'owner',
    stock_id: stock.id,
    purchase_date: date,
    invested_amount: amount,
    shares: qty,
    created_at: `${date}T03:00:00.000Z`,
    updated_at: `${date}T03:00:00.000Z`,
    stocks: stock,
  };
}

const CPALL_TX = purchase('tx-1', CPALL_STOCK, '2026-08-03', '5000.00', '100.0000');
const GOLD_TX = purchase('tx-2', GOLD_STOCK, '2026-08-05', '41000.00', '1.0000');

function latest(stock: typeof CPALL_STOCK, price: string, priceDate: string) {
  return {
    stock_id: stock.id,
    symbol: stock.symbol,
    price,
    provider: 'yahoo',
    captured_at: `${priceDate}T10:00:00.000Z`,
    price_date: priceDate,
    is_stale: false,
    asset_class: stock.asset_class,
  };
}

type Tables = Partial<
  Record<
    | 'transactions'
    | 'latest_market_prices'
    | 'dividends'
    | 'stocks'
    | 'market_prices'
    | 'price_sync_logs',
    unknown[]
  >
>;

/** One recording mock per table, so each query gets the rows its table would hold. */
function ctxWith(tables: Tables): ToolContext & { calls: () => RecordedCall[] } {
  const mocks = new Map<string, ReturnType<typeof createSupabaseMock>>();
  const client = {
    from(table: string) {
      let mock = mocks.get(table);
      if (!mock) {
        mock = createSupabaseMock({ data: tables[table as keyof Tables] ?? [] });
        mocks.set(table, mock);
      }
      return mock.supabase.from(table);
    },
  } as unknown as DataClient;
  return {
    client,
    now: NOW,
    calls: () => [...mocks.values()].flatMap((mock) => mock.calls),
  };
}

const BASE: Tables = {
  transactions: [CPALL_TX, GOLD_TX],
  latest_market_prices: [latest(CPALL_STOCK, '55.00', '2026-08-20')],
  stocks: [CPALL_STOCK, GOLD_STOCK],
};

describe('holdings and summary', () => {
  it('reports an unpriced holding as missing, never as a loss', async () => {
    const out = await listHoldings(ctxWith(BASE), {});
    const gold = out.holdings.find((holding) => holding.symbol === 'GOLD96.5');

    expect(gold).toMatchObject({
      currentValue: null,
      profitLoss: null,
      priceStatus: 'missing',
      quantity: '1',
      unit: 'baht_weight',
    });
    expect((await getPortfolioSummary(ctxWith(BASE), {})).hasIncompletePricing).toBe(true);
  });

  it('reports a price two business days old as stale', async () => {
    const ctx = ctxWith({
      ...BASE,
      latest_market_prices: [latest(CPALL_STOCK, '55.00', '2026-08-18')],
    });

    const out = await listHoldings(ctx, {});

    expect(out.holdings.find((holding) => holding.symbol === 'CPALL')?.priceStatus).toBe(
      'stale',
    );
  });

  it('matches the dashboard totals for the same rows', async () => {
    const ctx = ctxWith(BASE);
    const dashboard = computePortfolio(
      toPositionInputs(
        await fetchTransactions(ctx.client),
        await fetchLatestPrices(ctx.client, NOW),
        await fetchDividends(ctx.client),
      ),
    );

    const summary = await getPortfolioSummary(ctxWith(BASE), {});

    expect(summary).toMatchObject({
      totalInvested: dashboard.totalInvested,
      pricedInvested: dashboard.pricedInvested,
      currentValue: dashboard.currentValue,
      profitLoss: dashboard.profitLoss,
      returnPercent: dashboard.returnPercent,
      asOf: NOW.toISOString(),
    });
    expect(summary.totalInvested).toBe('46000.00');
    expect(summary.currentValue).toBe('5500.00');
  });

  it('narrows holdings to one asset class', async () => {
    const out = await listHoldings(ctxWith(BASE), { assetClass: 'gold' });

    expect(out.holdings.map((holding) => holding.symbol)).toEqual(['GOLD96.5']);
  });

  it('splits value by asset class over priced holdings only', async () => {
    const out = await getAllocation(ctxWith(BASE), {});

    expect(out.allocation).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ assetClass: 'thai_stock', value: '5500.00', percent: 100 }),
        expect.objectContaining({ assetClass: 'gold', value: null }),
      ]),
    );
  });
});

describe('symbols', () => {
  const stocks = [
    {
      id: 'a',
      symbol: 'SCBS&P500A',
      nameTh: '',
      market: 'FUND',
      assetClass: 'mutual_fund',
      unit: 'unit',
      isActive: true,
    },
  ] as const;

  it('resolves a symbol typed in lower case with spaces', () => {
    expect(resolveSymbol(stocks, ' scbs&p500a ').id).toBe('a');
  });

  it('rejects an unknown symbol by name', () => {
    expect(() => resolveSymbol(stocks, 'XYZ')).toThrow(
      new ToolInputError('unknown symbol: XYZ'),
    );
  });
});

describe('listTransactions', () => {
  it('resolves " cpall " to CPALL and filters purchases by it', async () => {
    const ctx = ctxWith(BASE);

    await listTransactions(ctx, { symbol: ' cpall ' });

    const call = ctx.calls().find((recorded) => recorded.table === 'transactions');
    expect(call?.filters).toContainEqual({ method: 'eq', args: ['stock_id', 'stock-cpall'] });
  });

  it('answers newest first with decimal strings', async () => {
    const out = await listTransactions(ctxWith(BASE), {});

    expect(out.transactions[0]).toEqual({
      date: '2026-08-03',
      symbol: 'CPALL',
      nameTh: 'ซีพี ออลล์',
      assetClass: 'thai_stock',
      investedAmount: '5000.00',
      quantity: '100.0000',
      unit: 'share',
    });
  });

  it('rejects an unknown symbol by name', async () => {
    await expect(listTransactions(ctxWith(BASE), { symbol: 'XYZ' })).rejects.toThrow(
      /unknown symbol: XYZ/,
    );
  });

  it('rejects from later than to, and a malformed date', async () => {
    await expect(
      listTransactions(ctxWith(BASE), { from: '2026-09-01', to: '2026-08-01' }),
    ).rejects.toThrow(ToolInputError);
    await expect(listTransactions(ctxWith(BASE), { from: '1/8/2026' })).rejects.toThrow(
      ToolInputError,
    );
  });

  it('caps limit at 1000 and reports total before the limit', async () => {
    const rows = Array.from({ length: 1500 }, (_, i) =>
      purchase(`tx-${i}`, CPALL_STOCK, '2026-08-03', '100.00', '1.0000'),
    );

    const out = await listTransactions(ctxWith({ ...BASE, transactions: rows }), {
      limit: 5000,
    });

    expect(out.total).toBe(1500);
    expect(out.transactions).toHaveLength(1000);
  });

  it('returns 100 purchases by default', async () => {
    const rows = Array.from({ length: 150 }, (_, i) =>
      purchase(`tx-${i}`, CPALL_STOCK, '2026-08-03', '100.00', '1.0000'),
    );

    const out = await listTransactions(ctxWith({ ...BASE, transactions: rows }), {});

    expect(out.transactions).toHaveLength(100);
  });
});

describe('listDividends', () => {
  it('lists dividends with the owner note kept as data', async () => {
    const ctx = ctxWith({
      ...BASE,
      dividends: [
        {
          id: 'd-1',
          user_id: 'owner',
          stock_id: 'stock-cpall',
          pay_date: '2026-08-10',
          amount: '120.50',
          note: 'interim',
          created_at: '2026-08-10T00:00:00.000Z',
          updated_at: '2026-08-10T00:00:00.000Z',
          stocks: CPALL_STOCK,
        },
      ],
    });

    const out = await listDividends(ctx, {});

    expect(out).toEqual({
      total: 1,
      dividends: [
        { payDate: '2026-08-10', symbol: 'CPALL', amount: '120.50', note: 'interim' },
      ],
    });
  });
});

describe('history', () => {
  const HISTORY = [
    {
      stock_id: 'stock-cpall',
      price_date: '2026-06-01',
      price: '50.00',
      provider: 'yahoo',
      captured_at: '2026-06-01T10:00:00Z',
    },
    {
      stock_id: 'stock-cpall',
      price_date: '2026-08-04',
      price: '52.00',
      provider: 'yahoo',
      captured_at: '2026-08-04T10:00:00Z',
    },
    {
      stock_id: 'stock-cpall',
      price_date: '2026-08-04',
      price: '52.50',
      provider: 'manual',
      captured_at: '2026-08-04T12:00:00Z',
    },
    {
      stock_id: 'stock-cpall',
      price_date: '2026-08-20',
      price: '55.00',
      provider: 'yahoo',
      captured_at: '2026-08-20T10:00:00Z',
    },
  ];

  it('keeps the last capture of each day and narrows to the range', async () => {
    const out = await getPriceHistory(ctxWith({ ...BASE, market_prices: HISTORY }), {
      symbol: 'cpall',
      range: '1M',
    });

    expect(out.prices).toEqual([
      { date: '2026-08-04', price: '52.50', provider: 'manual' },
      { date: '2026-08-20', price: '55.00', provider: 'yahoo' },
    ]);
  });

  it('narrows the value history to the range', async () => {
    const out = await getPortfolioValueHistory(ctxWith({ ...BASE, market_prices: HISTORY }), {
      range: '1M',
    });

    expect(out.points.length).toBeGreaterThan(0);
    expect(out.points.every((point) => point.date >= '2026-07-20')).toBe(true);
  });

  it('rejects a range it does not know', async () => {
    await expect(
      getPriceHistory(ctxWith(BASE), { symbol: 'CPALL', range: '2W' as never }),
    ).rejects.toThrow(ToolInputError);
  });
});

describe('getSyncStatus', () => {
  it('counts stale and missing prices among holdings and lists recent runs', async () => {
    const ctx = ctxWith({
      ...BASE,
      latest_market_prices: [latest(CPALL_STOCK, '55.00', '2026-08-10')],
      price_sync_logs: [
        {
          id: 'run-1',
          provider: 'yahoo+huasengheng',
          started_at: '2026-08-20T01:00:00Z',
          completed_at: '2026-08-20T01:00:05Z',
          status: 'partial',
          total_assets: 2,
          success_count: 1,
          failed_count: 1,
          error_message: 'GOLD96.5: no quote',
        },
      ],
    });

    const out = await getSyncStatus(ctx, {});

    expect(out.staleCount).toBe(1);
    expect(out.missingCount).toBe(1);
    expect(out.runs[0]).toMatchObject({
      status: 'partial',
      errorMessage: 'GOLD96.5: no quote',
    });
    expect(ctx.calls().find((call) => call.table === 'price_sync_logs')?.limit).toBe(5);
  });
});
