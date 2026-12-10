import { describe, expect, it } from 'vitest';

import {
  bangkokDate,
  describeFailures,
  priceIsPlausible,
  syncStatus,
} from '../functions/_shared/prices.ts';

describe('bangkokDate', () => {
  it('reads the calendar day in Bangkok', () => {
    expect(bangkokDate(new Date('2026-12-10T16:59:00Z'))).toBe('2026-12-10');
    expect(bangkokDate(new Date('2026-12-10T17:00:00Z'))).toBe('2026-12-11');
  });

  it('answers null for an invalid time', () => {
    expect(bangkokDate(new Date('nope'))).toBeNull();
  });
});

describe('priceIsPlausible', () => {
  it('accepts any positive price when there is nothing to compare with', () => {
    expect(priceIsPlausible('40.25', null)).toBe(true);
  });

  it('accepts an ordinary move', () => {
    expect(priceIsPlausible('42.00', '40.00')).toBe(true);
    expect(priceIsPlausible('30.00', '40.00')).toBe(true);
  });

  it('accepts a move right at the limit', () => {
    expect(priceIsPlausible('60.00', '40.00')).toBe(true);
    expect(priceIsPlausible('20.00', '40.00')).toBe(true);
  });

  it('rejects a move beyond it, which is a parse error far more often than a market', () => {
    // A misplaced decimal point, or a price in the wrong unit, looks like this.
    expect(priceIsPlausible('402.50', '40.25')).toBe(false);
    expect(priceIsPlausible('4.02', '40.25')).toBe(false);
  });

  it('honours an explicit limit', () => {
    expect(priceIsPlausible('45.00', '40.00', 0.1)).toBe(false);
    expect(priceIsPlausible('44.00', '40.00', 0.1)).toBe(true);
  });

  it('rejects a price that is not a positive number', () => {
    expect(priceIsPlausible('0', null)).toBe(false);
    expect(priceIsPlausible('-1', '40')).toBe(false);
    expect(priceIsPlausible('abc', '40')).toBe(false);
  });

  it('ignores an unusable previous price rather than rejecting a good new one', () => {
    expect(priceIsPlausible('40.00', '0')).toBe(true);
    expect(priceIsPlausible('40.00', 'abc')).toBe(true);
  });
});

describe('syncStatus', () => {
  it('reports success when every held asset was priced', () => {
    expect(syncStatus(3, 3)).toBe('success');
  });

  it('reports partial when some were', () => {
    expect(syncStatus(3, 1)).toBe('partial');
  });

  it('reports failed when none were', () => {
    expect(syncStatus(3, 0)).toBe('failed');
  });

  it('reports success when there was nothing to price', () => {
    expect(syncStatus(0, 0)).toBe('success');
  });
});

describe('describeFailures', () => {
  it('names each asset and why', () => {
    expect(
      describeFailures([
        { symbol: 'PTT', reason: 'no-quote' },
        { symbol: 'AOT', reason: 'implausible', price: '402.50', previous: '40.25' },
      ]),
    ).toBe('PTT: no quote; AOT: rejected 402.50 (previous 40.25)');
  });

  it('is null when nothing failed', () => {
    expect(describeFailures([])).toBeNull();
  });
});
