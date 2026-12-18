import { describe, expect, it } from 'vitest';

import {
  allocationByClass,
  bahtWeightToGrams,
  profitSeries,
  valueSeries,
  type HoldingHistory,
} from '../analytics';
import { computePortfolio, type PositionInput } from '../portfolio';

function priced(price: string) {
  return {
    price,
    provider: 'mock',
    capturedAt: '2026-12-10T09:00:00.000Z',
    priceDate: '2026-12-10',
    status: 'fresh' as const,
  };
}

function input(
  symbol: string,
  assetClass: PositionInput['assetClass'],
  invested: string,
  quantity: string,
  price: string | null,
): PositionInput {
  return {
    stockId: `id-${symbol}`,
    symbol,
    nameTh: symbol,
    assetClass,
    unit:
      assetClass === 'gold' ? 'baht_weight' : assetClass === 'mutual_fund' ? 'unit' : 'share',
    transactions: [{ purchaseDate: '2026-11-01', investedAmount: invested, shares: quantity }],
    price: price === null ? null : priced(price),
  };
}

describe('allocationByClass', () => {
  it('sums current value per asset class, largest first, as a share of the whole', () => {
    const { positions } = computePortfolio([
      input('PTT', 'thai_stock', '20000', '600', '35.00'), // 21,000
      input('CPALL', 'thai_stock', '12500', '200', '60.00'), // 12,000
      input('GOLD965', 'gold', '60000', '1', '60450.00'), // 60,450
      input('FUND', 'mutual_fund', '7000', '1000', '6.5500'), // 6,550
    ]);

    expect(allocationByClass(positions)).toEqual([
      { assetClass: 'gold', value: '60450.00', percent: 60.45, positionCount: 1 },
      { assetClass: 'thai_stock', value: '33000.00', percent: 33, positionCount: 2 },
      { assetClass: 'mutual_fund', value: '6550.00', percent: 6.55, positionCount: 1 },
    ]);
  });

  it('values a class only from its priced positions, and says when none are priced', () => {
    const { positions } = computePortfolio([
      input('PTT', 'thai_stock', '20000', '600', '35.00'),
      input('CPALL', 'thai_stock', '12500', '200', null),
      input('FUND', 'mutual_fund', '7000', '1000', null),
    ]);

    expect(allocationByClass(positions)).toEqual([
      { assetClass: 'thai_stock', value: '21000.00', percent: 100, positionCount: 2 },
      { assetClass: 'mutual_fund', value: null, percent: null, positionCount: 1 },
    ]);
  });

  it('lists classes with nothing priced after every class with a value', () => {
    const { positions } = computePortfolio([
      input('FUND', 'mutual_fund', '7000', '1000', null),
      input('GOLD965', 'gold', '60000', '1', null),
      input('PTT', 'thai_stock', '20000', '600', '35.00'),
    ]);

    const rows = allocationByClass(positions);
    expect(rows[0]).toMatchObject({ assetClass: 'thai_stock', percent: 100 });
    expect(rows.slice(1).map((row) => row.value)).toEqual([null, null]);
  });

  it('is empty for an empty portfolio', () => {
    expect(allocationByClass([])).toEqual([]);
  });
});

describe('valueSeries', () => {
  const PTT: HoldingHistory = {
    stockId: 'ptt',
    purchases: [
      { purchaseDate: '2026-11-03', investedAmount: '3400', shares: '100' },
      { purchaseDate: '2026-12-01', investedAmount: '3500', shares: '100' },
    ],
    prices: [
      // Before the first purchase: there is nothing to value yet.
      { priceDate: '2026-11-02', price: '33.00' },
      { priceDate: '2026-11-03', price: '34.00' },
      { priceDate: '2026-11-20', price: '36.00' },
      { priceDate: '2026-12-01', price: '35.00' },
    ],
  };

  it('values the quantity held on each priced day at that day’s price', () => {
    expect(valueSeries([PTT])).toEqual([
      { date: '2026-11-03', invested: '3400.00', value: '3400.00' },
      { date: '2026-11-20', invested: '3400.00', value: '3600.00' },
      { date: '2026-12-01', invested: '6900.00', value: '7000.00' },
    ]);
  });

  it('carries a holding’s last known price forward to days only others were priced', () => {
    const gold: HoldingHistory = {
      stockId: 'gold',
      purchases: [{ purchaseDate: '2026-11-01', investedAmount: '60000', shares: '1' }],
      prices: [
        { priceDate: '2026-11-01', price: '60000.00' },
        { priceDate: '2026-11-25', price: '61000.00' },
      ],
    };

    const series = valueSeries([PTT, gold]);
    const nov20 = series.find((point) => point.date === '2026-11-20');
    // PTT 100 × 36 + gold 1 × 60,000 (its price from 1 November).
    expect(nov20).toEqual({ date: '2026-11-20', invested: '63400.00', value: '63600.00' });
  });

  it('has no value on a day a held asset had never been priced, rather than leaving it out', () => {
    const fund: HoldingHistory = {
      stockId: 'fund',
      purchases: [{ purchaseDate: '2026-11-10', investedAmount: '5000', shares: '500' }],
      prices: [{ priceDate: '2026-11-25', price: '10.2000' }],
    };

    const series = valueSeries([PTT, fund]);
    expect(series.find((point) => point.date === '2026-11-20')).toEqual({
      date: '2026-11-20',
      invested: '8400.00',
      value: null,
    });
    expect(series.find((point) => point.date === '2026-11-25')).toEqual({
      date: '2026-11-25',
      invested: '8400.00',
      value: '8700.00',
    });
  });

  it('is empty without prices or without purchases', () => {
    expect(valueSeries([])).toEqual([]);
    expect(valueSeries([{ ...PTT, prices: [] }])).toEqual([]);
    expect(valueSeries([{ ...PTT, purchases: [] }])).toEqual([]);
  });

  it('rejects an invalid price instead of producing NaN', () => {
    expect(() =>
      valueSeries([{ ...PTT, prices: [{ priceDate: '2026-11-03', price: 'abc' }] }]),
    ).toThrow(/price/);
  });
});

describe('profitSeries', () => {
  it('states each day as value minus what had been invested by then', () => {
    expect(
      profitSeries([
        { date: '2026-12-01', invested: '1000.00', value: '1100.00' },
        { date: '2026-12-02', invested: '1500.00', value: '1400.50' },
      ]),
    ).toEqual([
      {
        date: '2026-12-01',
        invested: '1000.00',
        value: '1100.00',
        profit: '100.00',
        percent: 10,
      },
      {
        date: '2026-12-02',
        invested: '1500.00',
        value: '1400.50',
        profit: '-99.50',
        percent: -6.63,
      },
    ]);
  });

  it('reports zero, not nothing, when value equals cost', () => {
    expect(profitSeries([{ date: '2026-12-01', invested: '500.00', value: '500.00' }])).toEqual(
      [{ date: '2026-12-01', invested: '500.00', value: '500.00', profit: '0.00', percent: 0 }],
    );
  });

  it('leaves a day without a value without a profit, rather than calling it a total loss', () => {
    expect(profitSeries([{ date: '2026-12-01', invested: '500.00', value: null }])).toEqual([
      { date: '2026-12-01', invested: '500.00', value: null, profit: null, percent: null },
    ]);
  });

  it('has nothing to say about no days', () => {
    expect(profitSeries([])).toEqual([]);
  });
});

describe('bahtWeightToGrams', () => {
  it('converts a gold bar baht-weight at 15.244 grams', () => {
    expect(bahtWeightToGrams('1')).toBe('15.24');
    expect(bahtWeightToGrams('0.0656')).toBe('1.00');
    expect(bahtWeightToGrams('2.5')).toBe('38.11');
  });

  it('refuses a value that is not a quantity', () => {
    expect(() => bahtWeightToGrams('abc')).toThrow();
  });
});
