import { bangkokDate, formatDate } from '@dcafolio/shared';
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Route, Routes } from 'react-router-dom';

import { createAuthValue, renderWithAuth } from '@/test/auth-harness';
import { phrase } from '@/test/i18n-harness';

const state = vi.hoisted(() => ({
  transactions: [] as unknown[],
  prices: [] as unknown[],
  dividends: [] as unknown[],
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const builder: Record<string, unknown> = {
        then: (resolve: (value: unknown) => unknown) =>
          Promise.resolve(
            resolve({
              data:
                table === 'transactions'
                  ? state.transactions
                  : table === 'latest_market_prices'
                    ? state.prices
                    : table === 'dividends'
                      ? state.dividends
                      : [],
              error: null,
            }),
          ),
      };
      for (const method of ['select', 'eq', 'gte', 'lte', 'order', 'range']) {
        builder[method] = () => builder;
      }
      return builder;
    },
  },
}));

const { StockDetailPage } = await import('@/pages/StockDetailPage');

const STOCK_ROW = {
  id: 'stock-cpall',
  symbol: 'CPALL',
  name_th: 'บริษัท ซีพี ออลล์ จำกัด (มหาชน)',
  market: 'SET',
  asset_class: 'thai_stock',
  unit: 'share',
  is_active: true,
};

const FUND_ROW = {
  id: 'fund-1',
  symbol: 'TESTFUND',
  name_th: 'กองทุนเปิดทดสอบ',
  market: 'FUND',
  asset_class: 'mutual_fund',
  unit: 'unit',
  is_active: true,
};

function transactionRow(
  id: string,
  invested: string,
  shares: string,
  date: string,
  stock: typeof STOCK_ROW = STOCK_ROW,
) {
  return {
    id,
    user_id: 'user-1',
    stock_id: stock.id,
    purchase_date: date,
    invested_amount: invested,
    shares,
    created_at: `${date}T10:00:00.000Z`,
    updated_at: `${date}T10:00:00.000Z`,
    stocks: stock,
  };
}

function render(symbol: string) {
  return renderWithAuth(
    <Routes>
      <Route path="/stocks/:symbol" element={<StockDetailPage />} />
    </Routes>,
    {
      auth: createAuthValue({ status: 'authenticated' }),
      initialEntries: [`/stocks/${symbol}`],
    },
  );
}

// Today in Bangkok, so the price reads as current whenever the suite runs.
const TODAY = bangkokDate(new Date())!;

beforeEach(() => {
  state.dividends = [];
  state.transactions = [
    transactionRow('t1', '39250.00', '625', '2026-06-09'),
    transactionRow('t2', '39250.00', '625', '2026-07-09'),
  ];
  state.prices = [
    {
      stock_id: 'stock-cpall',
      symbol: 'CPALL',
      price: '65.25',
      provider: 'mock',
      captured_at: new Date().toISOString(),
      price_date: TODAY,
      is_stale: false,
    },
  ];
});

describe('StockDetailPage', () => {
  it('shows the position exactly as the design specifies', async () => {
    render('CPALL');

    expect(await screen.findByRole('heading', { name: 'CPALL' })).toBeInTheDocument();
    expect(screen.getByText('บริษัท ซีพี ออลล์ จำกัด (มหาชน)')).toBeInTheDocument();
    expect(screen.getByText('1,250')).toBeInTheDocument();
    expect(screen.getAllByText('฿78,500.00').length).toBeGreaterThan(0);
    expect(screen.getByText('฿62.80')).toBeInTheDocument();
    expect(screen.getByText('฿65.25')).toBeInTheDocument();
    expect(screen.getByText('฿81,562.50')).toBeInTheDocument();
    expect(screen.getByText('+฿3,062.50')).toBeInTheDocument();
    expect(screen.getByText('+3.90%')).toBeInTheDocument();
  });

  it('lists the purchase history with a derived price per share', async () => {
    render('CPALL');

    expect(await screen.findByText(phrase('stock.purchaseHistory'))).toBeInTheDocument();
    expect(screen.getByText('09/06/2026')).toBeInTheDocument();
    expect(screen.getByText('09/07/2026')).toBeInTheDocument();
    expect(screen.getAllByText(phrase('per.share', { value: '฿62.80' }))).toHaveLength(2);
  });

  it('names the provider, the day the price describes and when it was fetched', async () => {
    render('CPALL');

    expect(
      await screen.findByText(
        phrase('stock.priceFrom', {
          // The source's readable name, not its id.
          provider: 'Mock provider',
          date: formatDate(TODAY),
          time: phrase('time.justNow'),
        }),
      ),
    ).toBeInTheDocument();
  });

  it('adds the dividends received to the return', async () => {
    // Cost 78,500, worth 81,562.50: a 3,062.50 gain, plus 1,437.50 of
    // dividends, is a 4,500.00 total return — 5.73% of cost.
    state.dividends = [
      {
        id: 'd1',
        user_id: 'user-1',
        stock_id: 'stock-cpall',
        pay_date: '2026-09-10',
        amount: '1437.50',
        note: null,
        created_at: '2026-09-10T10:00:00.000Z',
        updated_at: '2026-09-10T10:00:00.000Z',
        stocks: STOCK_ROW,
      },
    ];
    render('CPALL');

    expect(await screen.findByText(phrase('stock.dividendIncome'))).toBeInTheDocument();
    expect(screen.getByText('฿1,437.50')).toBeInTheDocument();
    expect(screen.getByText(phrase('stock.totalReturn'))).toBeInTheDocument();
    expect(screen.getByText('+฿4,500.00', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('+5.73%', { exact: false })).toBeInTheDocument();
  });

  it('counts a fund in units and shows its NAV to four decimals', async () => {
    state.transactions = [transactionRow('f1', '1000.00', '81.0005', '2026-12-01', FUND_ROW)];
    state.prices = [
      {
        stock_id: 'fund-1',
        symbol: 'TESTFUND',
        price: '12.3456',
        provider: 'sec',
        captured_at: new Date().toISOString(),
        price_date: TODAY,
        is_stale: false,
      },
    ];
    render('TESTFUND');

    expect(await screen.findByText(phrase('quantity.unit'))).toBeInTheDocument();
    expect(screen.getByText(phrase('assetClass.mutual_fund'))).toBeInTheDocument();
    expect(screen.getByText('฿12.3456')).toBeInTheDocument();
    expect(screen.getByText(`81.0005 ${phrase('unit.unit')}`)).toBeInTheDocument();
  });

  it('says so plainly when no purchase of that stock exists', async () => {
    render('PTT');

    expect(
      await screen.findByText(phrase('stock.emptyTitle', { symbol: 'PTT' })),
    ).toBeInTheDocument();
  });

  it('still shows cost figures when there is no price', async () => {
    state.prices = [];
    render('CPALL');

    expect(await screen.findByText('฿62.80')).toBeInTheDocument();
    expect(screen.getByText(phrase('stock.noPriceCaptured'))).toBeInTheDocument();
  });
});
