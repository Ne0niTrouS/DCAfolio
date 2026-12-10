import { describe, expect, it } from 'vitest';

import { computePortfolio, computePosition, type PositionInput } from '../portfolio';

function priced(price: string, status: 'fresh' | 'stale' = 'fresh') {
  return {
    price,
    provider: 'mock',
    capturedAt: '2026-08-20T09:00:00.000Z',
    priceDate: '2026-08-20',
    status,
  };
}

const CPALL: PositionInput = {
  stockId: 'stock-cpall',
  symbol: 'CPALL',
  nameTh: 'บริษัท ซีพี ออลล์ จำกัด (มหาชน)',
  assetClass: 'thai_stock',
  unit: 'share',
  transactions: [
    { purchaseDate: '2026-06-09', investedAmount: '39250.00', shares: '625' },
    { purchaseDate: '2026-07-09', investedAmount: '39250.00', shares: '625' },
  ],
  price: priced('65.25'),
};

describe('computePosition', () => {
  it('aggregates a single purchase', () => {
    const position = computePosition({
      stockId: 's1',
      symbol: 'PTT',
      nameTh: 'บริษัท ปตท. จำกัด (มหาชน)',
      assetClass: 'thai_stock',
      unit: 'share',
      transactions: [{ purchaseDate: '2026-08-09', investedAmount: '12500', shares: '200' }],
      price: priced('65.00'),
    });

    expect(position.totalInvested).toBe('12500.00');
    expect(position.totalShares).toBe('200');
    expect(position.averageCost).toBe('62.50');
    expect(position.currentPrice).toBe('65.00');
    expect(position.currentValue).toBe('13000.00');
    expect(position.profitLoss).toBe('500.00');
    expect(position.returnPercent).toBe(4);
    expect(position.transactionCount).toBe(1);
  });

  it('aggregates multiple purchases at different prices', () => {
    const position = computePosition({
      stockId: 's1',
      symbol: 'AOT',
      nameTh: 'บริษัท ท่าอากาศยานไทย จำกัด (มหาชน)',
      assetClass: 'thai_stock',
      unit: 'share',
      transactions: [
        { purchaseDate: '2026-06-09', investedAmount: '10000', shares: '200' }, // 50.00
        { purchaseDate: '2026-07-09', investedAmount: '12000', shares: '200' }, // 60.00
      ],
      price: priced('50.00'),
    });

    expect(position.totalInvested).toBe('22000.00');
    expect(position.totalShares).toBe('400');
    expect(position.averageCost).toBe('55.00');
    expect(position.currentValue).toBe('20000.00');
    expect(position.profitLoss).toBe('-2000.00');
    expect(position.returnPercent).toBe(-9.09);
  });

  it('reports exactly zero profit when the price equals the average cost', () => {
    const position = computePosition({
      stockId: 's1',
      symbol: 'BBL',
      nameTh: 'ธนาคารกรุงเทพ จำกัด (มหาชน)',
      assetClass: 'thai_stock',
      unit: 'share',
      transactions: [{ purchaseDate: '2026-08-09', investedAmount: '10000', shares: '200' }],
      price: priced('50.00'),
    });

    expect(position.profitLoss).toBe('0.00');
    expect(position.returnPercent).toBe(0);
  });

  it('keeps cost figures usable when there is no market price', () => {
    const position = computePosition({ ...CPALL, price: null });

    expect(position.totalInvested).toBe('78500.00');
    expect(position.averageCost).toBe('62.80');
    expect(position.currentPrice).toBeNull();
    expect(position.currentValue).toBeNull();
    expect(position.profitLoss).toBeNull();
    expect(position.returnPercent).toBeNull();
    expect(position.priceStatus).toBe('missing');
  });

  it('still computes with a stale price, but flags it', () => {
    const position = computePosition({ ...CPALL, price: priced('65.25', 'stale') });

    expect(position.currentValue).toBe('81562.50');
    expect(position.priceStatus).toBe('stale');
    expect(position.provider).toBe('mock');
    expect(position.priceCapturedAt).toBe('2026-08-20T09:00:00.000Z');
  });

  it('handles a position with no transactions without dividing by zero', () => {
    const position = computePosition({
      stockId: 's1',
      symbol: 'SCC',
      nameTh: 'บริษัท ปูนซิเมนต์ไทย จำกัด (มหาชน)',
      assetClass: 'thai_stock',
      unit: 'share',
      transactions: [],
      price: priced('100.00'),
    });

    expect(position.totalInvested).toBe('0.00');
    expect(position.totalShares).toBe('0');
    expect(position.averageCost).toBeNull();
    expect(position.currentValue).toBe('0.00');
    expect(position.returnPercent).toBeNull();
  });

  it('rejects an invalid amount instead of producing NaN', () => {
    expect(() =>
      computePosition({
        stockId: 's1',
        symbol: 'PTT',
        nameTh: 'บริษัท ปตท. จำกัด (มหาชน)',
        assetClass: 'thai_stock',
        unit: 'share',
        transactions: [{ purchaseDate: '2026-08-09', investedAmount: 'abc', shares: '200' }],
        price: null,
      }),
    ).toThrow(/investedAmount/);
  });
});

describe('computePortfolio', () => {
  const portfolioInputs: PositionInput[] = [
    CPALL,
    {
      stockId: 'stock-ptt',
      symbol: 'PTT',
      nameTh: 'บริษัท ปตท. จำกัด (มหาชน)',
      assetClass: 'thai_stock',
      unit: 'share',
      transactions: [{ purchaseDate: '2026-08-09', investedAmount: '20000', shares: '600' }],
      price: priced('35.00'),
    },
  ];

  it('totals every position', () => {
    const portfolio = computePortfolio(portfolioInputs);

    expect(portfolio.totalInvested).toBe('98500.00');
    expect(portfolio.totalShares).toBe('1850');
    expect(portfolio.currentValue).toBe('102562.50');
    expect(portfolio.profitLoss).toBe('4062.50');
    expect(portfolio.returnPercent).toBe(4.12);
    expect(portfolio.transactionCount).toBe(3);
    expect(portfolio.hasIncompletePricing).toBe(false);
  });

  it('allocates by current value, largest position first', () => {
    const portfolio = computePortfolio(portfolioInputs);

    expect(portfolio.positions.map((p) => p.symbol)).toEqual(['CPALL', 'PTT']);
    expect(portfolio.positions[0]!.allocationPercent).toBe(79.52);
    expect(portfolio.positions[1]!.allocationPercent).toBe(20.48);
  });

  it('flags incomplete pricing and still values what it can', () => {
    const portfolio = computePortfolio([CPALL, { ...portfolioInputs[1]!, price: null }]);

    expect(portfolio.hasIncompletePricing).toBe(true);
    expect(portfolio.currentValue).toBe('81562.50');
    expect(portfolio.totalInvested).toBe('98500.00');
    expect(portfolio.positions.find((p) => p.symbol === 'PTT')!.currentValue).toBeNull();
  });

  it('measures profit only against the cost of what was valued', () => {
    // CPALL cost 78,500 and is worth 81,562.50; PTT cost 20,000 and has no
    // price. Comparing CPALL's value with all 98,500 would report a 16,937.50
    // loss that does not exist.
    const portfolio = computePortfolio([CPALL, { ...portfolioInputs[1]!, price: null }]);

    expect(portfolio.pricedInvested).toBe('78500.00');
    expect(portfolio.profitLoss).toBe('3062.50');
    expect(portfolio.returnPercent).toBe(3.9);
    expect(portfolio.totalInvested).toBe('98500.00');
  });

  it('prices every position against the full cost when nothing is missing', () => {
    const portfolio = computePortfolio(portfolioInputs);

    expect(portfolio.pricedInvested).toBe(portfolio.totalInvested);
  });

  it('has no priced cost when nothing is priced', () => {
    const portfolio = computePortfolio([{ ...CPALL, price: null }]);

    expect(portfolio.pricedInvested).toBe('0.00');
    expect(portfolio.profitLoss).toBeNull();
  });

  it('reports no value at all when nothing is priced', () => {
    const portfolio = computePortfolio([
      { ...CPALL, price: null },
      { ...portfolioInputs[1]!, price: null },
    ]);

    expect(portfolio.currentValue).toBeNull();
    expect(portfolio.profitLoss).toBeNull();
    expect(portfolio.returnPercent).toBeNull();
    expect(portfolio.hasIncompletePricing).toBe(true);
  });

  it('handles an empty portfolio', () => {
    const portfolio = computePortfolio([]);

    expect(portfolio.positions).toEqual([]);
    expect(portfolio.totalInvested).toBe('0.00');
    expect(portfolio.totalShares).toBe('0');
    expect(portfolio.currentValue).toBeNull();
    expect(portfolio.profitLoss).toBeNull();
    expect(portfolio.returnPercent).toBeNull();
    expect(portfolio.dcaPerMonth).toBeNull();
    expect(portfolio.hasIncompletePricing).toBe(false);
  });

  it('orders unpriced positions by amount invested', () => {
    const portfolio = computePortfolio([
      { ...CPALL, price: null },
      { ...portfolioInputs[1]!, price: null },
    ]);

    expect(portfolio.positions.map((p) => p.symbol)).toEqual(['CPALL', 'PTT']);
    expect(portfolio.positions[0]!.allocationPercent).toBeNull();
  });
});

describe('dividends', () => {
  const PTT: PositionInput = {
    stockId: 'stock-ptt',
    symbol: 'PTT',
    nameTh: 'บริษัท ปตท. จำกัด (มหาชน)',
    assetClass: 'thai_stock',
    unit: 'share',
    transactions: [{ purchaseDate: '2026-08-09', investedAmount: '20000', shares: '600' }],
    price: priced('35.00'),
  };

  it('counts no dividend income when none is recorded', () => {
    const position = computePosition(PTT);

    expect(position.dividendIncome).toBe('0.00');
    expect(position.totalReturn).toBe('1000.00');
    expect(position.totalReturnPercent).toBe(5);
  });

  it('adds dividends to the return without touching cost or quantity', () => {
    const position = computePosition({
      ...PTT,
      dividends: [
        { payDate: '2026-09-10', amount: '540.00' },
        { payDate: '2027-03-10', amount: '660.50' },
      ],
    });

    expect(position.dividendIncome).toBe('1200.50');
    expect(position.totalInvested).toBe('20000.00');
    expect(position.totalShares).toBe('600');
    expect(position.averageCost).toBe('33.33');
    expect(position.profitLoss).toBe('1000.00');
    expect(position.totalReturn).toBe('2200.50');
    expect(position.totalReturnPercent).toBe(11);
  });

  it('turns a price loss into a smaller total loss', () => {
    const position = computePosition({
      ...PTT,
      price: priced('30.00'),
      dividends: [{ payDate: '2026-09-10', amount: '500' }],
    });

    expect(position.profitLoss).toBe('-2000.00');
    expect(position.totalReturn).toBe('-1500.00');
    expect(position.totalReturnPercent).toBe(-7.5);
  });

  it('still reports dividends received when there is no price, but no total return', () => {
    const position = computePosition({
      ...PTT,
      price: null,
      dividends: [{ payDate: '2026-09-10', amount: '540' }],
    });

    expect(position.dividendIncome).toBe('540.00');
    expect(position.totalReturn).toBeNull();
    expect(position.totalReturnPercent).toBeNull();
  });

  it('rejects an invalid dividend amount instead of producing NaN', () => {
    expect(() =>
      computePosition({ ...PTT, dividends: [{ payDate: '2026-09-10', amount: 'abc' }] }),
    ).toThrow(/dividend/);
  });

  it('sums dividends across the portfolio and measures total return against priced cost', () => {
    const portfolio = computePortfolio([
      { ...PTT, dividends: [{ payDate: '2026-09-10', amount: '1000' }] },
      { ...CPALL, price: null, dividends: [{ payDate: '2026-09-10', amount: '300' }] },
    ]);

    // All cash received counts as dividend income…
    expect(portfolio.dividendIncome).toBe('1300.00');
    // …but the return only covers what could be valued: PTT's 1,000 gain
    // plus PTT's 1,000 of dividends, against PTT's 20,000 cost.
    expect(portfolio.totalReturn).toBe('2000.00');
    expect(portfolio.totalReturnPercent).toBe(10);
  });

  it('has no total return when nothing is priced', () => {
    const portfolio = computePortfolio([{ ...PTT, price: null }]);

    expect(portfolio.dividendIncome).toBe('0.00');
    expect(portfolio.totalReturn).toBeNull();
    expect(portfolio.totalReturnPercent).toBeNull();
  });
});
