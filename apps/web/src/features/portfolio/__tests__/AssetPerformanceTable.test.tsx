import type { Position } from '@dcafolio/calculation';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { phrase } from '@/test/i18n-harness';

import { AssetPerformanceTable } from '../AssetPerformanceTable';

function position(overrides: Partial<Position>): Position {
  return {
    stockId: 'ptt',
    symbol: 'PTT',
    nameTh: 'ปตท.',
    assetClass: 'thai_stock',
    unit: 'share',
    transactionCount: 1,
    totalInvested: '20000.00',
    totalShares: '600',
    averageCost: '33.33',
    currentPrice: '35.00',
    currentValue: '21000.00',
    profitLoss: '1000.00',
    returnPercent: 5,
    dividendIncome: '0.00',
    totalReturn: '1000.00',
    totalReturnPercent: 5,
    allocationPercent: 50,
    priceStatus: 'fresh',
    provider: 'yahoo',
    priceCapturedAt: '2026-12-09T10:00:00.000Z',
    priceDate: '2026-12-09',
    ...overrides,
  };
}

function setup(positions: Position[]) {
  render(
    <MemoryRouter>
      <AssetPerformanceTable positions={positions} />
    </MemoryRouter>,
  );
  return within(screen.getByRole('table'));
}

describe('AssetPerformanceTable', () => {
  it('restates gold in grams beside baht-weight', () => {
    const table = setup([
      position({
        symbol: 'GOLD965',
        assetClass: 'gold',
        unit: 'baht_weight',
        totalShares: '0.0656',
      }),
    ]);

    expect(table.getByText(phrase('unit.grams', { grams: '1.00' }))).toBeInTheDocument();
  });

  it('names where each price came from', () => {
    const table = setup([position({ provider: 'scbam' })]);

    expect(table.getByText('SCBAM')).toBeInTheDocument();
  });

  it('has the columns the dashboard specifies', () => {
    const table = setup([position({})]);

    expect(table.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      phrase('perf.asset'),
      phrase('perf.quantity'),
      phrase('perf.averageCost'),
      phrase('perf.currentPrice'),
      phrase('perf.marketValue'),
      phrase('perf.profitLoss'),
      phrase('perf.return'),
      phrase('perf.lastPrice'),
    ]);
  });

  it('states one row per holding, in its own unit and price precision', () => {
    const table = setup([
      position({}),
      position({
        stockId: 'fund',
        symbol: 'TESTFUND',
        assetClass: 'mutual_fund',
        unit: 'unit',
        totalShares: '81.0005',
        currentPrice: '12.3456',
        priceDate: '2026-12-08',
      }),
    ]);

    const [, ptt, fund] = table.getAllByRole('row');
    expect(within(ptt!).getByRole('link', { name: 'PTT' })).toHaveAttribute(
      'href',
      '/stocks/PTT',
    );
    expect(within(ptt!).getByText(`600 ${phrase('unit.share')}`)).toBeInTheDocument();
    expect(within(ptt!).getByText('+฿1,000.00', { exact: false })).toBeInTheDocument();
    expect(within(ptt!).getByText('09/12/2026')).toBeInTheDocument();
    expect(within(fund!).getByText('฿12.3456')).toBeInTheDocument();
    expect(within(fund!).getByText(`81.0005 ${phrase('unit.unit')}`)).toBeInTheDocument();
  });

  it('says plainly when a price is missing or out of date', () => {
    const table = setup([
      position({
        currentPrice: null,
        currentValue: null,
        profitLoss: null,
        returnPercent: null,
        priceStatus: 'missing',
        priceDate: null,
      }),
      position({
        stockId: 'aot',
        symbol: 'AOT',
        priceStatus: 'stale',
        priceDate: '2026-11-30',
      }),
    ]);

    const [, missing, stale] = table.getAllByRole('row');
    expect(within(missing!).getByText(phrase('perf.noPrice'))).toBeInTheDocument();
    expect(within(stale!).getByText(phrase('perf.stale'))).toBeInTheDocument();
  });
});
