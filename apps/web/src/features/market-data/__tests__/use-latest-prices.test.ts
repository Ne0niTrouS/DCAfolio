import { describe, expect, it } from 'vitest';

import { mapLatestPrice, resolvePriceStatus } from '../use-latest-prices';

const NOW = new Date('2026-08-20T10:00:00.000Z');

describe('resolvePriceStatus', () => {
  // NOW is Thursday 20 August 2026, 17:00 in Bangkok.
  it("treats today's price as fresh", () => {
    expect(resolvePriceStatus('2026-08-20', false, NOW)).toBe('fresh');
  });

  it("treats the previous business day's price as fresh", () => {
    expect(resolvePriceStatus('2026-08-19', false, NOW)).toBe('fresh');
  });

  it('treats a price two business days old as stale even when nothing flagged it', () => {
    expect(resolvePriceStatus('2026-08-18', false, NOW)).toBe('stale');
  });

  it('judges by the day the price describes, not when it was fetched', () => {
    // Monday's close fetched this morning is still Monday's close.
    expect(resolvePriceStatus('2026-08-17', false, NOW)).toBe('stale');
  });

  it('never upgrades a flagged price back to fresh', () => {
    expect(resolvePriceStatus('2026-08-20', true, NOW)).toBe('stale');
  });

  it('treats an unreadable date as stale rather than trusting it', () => {
    expect(resolvePriceStatus('not a date', false, NOW)).toBe('stale');
  });
});

describe('mapLatestPrice', () => {
  const row = {
    stock_id: 'stock-cpall',
    symbol: 'CPALL',
    price: '65.2500',
    provider: 'mock',
    captured_at: '2026-08-20T09:50:00.000Z',
    price_date: '2026-08-20',
    is_stale: false,
  };

  it('keeps the price as a decimal string and carries its date', () => {
    expect(mapLatestPrice(row, NOW)).toEqual({
      stockId: 'stock-cpall',
      symbol: 'CPALL',
      price: '65.2500',
      provider: 'mock',
      capturedAt: '2026-08-20T09:50:00.000Z',
      priceDate: '2026-08-20',
      status: 'fresh',
    });
  });

  it('normalises a numeric response', () => {
    expect(mapLatestPrice({ ...row, price: 65.25 }, NOW).price).toBe('65.25');
  });
});
