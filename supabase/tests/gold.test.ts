import { describe, expect, it } from 'vitest';

import { GOLD_PRICE_URL, GOLD_PROVIDER_ID, parseGoldQuote } from '../functions/_shared/gold.ts';

/**
 * Recorded 2026-12-10 from
 * GET https://apicheckprice.huasengheng.com/api/Values/GetPriceSeacon
 */
const RECORDED = {
  Bid965: 60520,
  Ask965: 60600,
  LastUpdate965: '2026-12-10T10:39:56.967',
  BidAssociation: 60450,
  AskAssociation: 60650,
  LastUpdateAssociation: '2026-12-10T10:23:54.757',
  Bid90: 3517.2,
  Bid40: 1368,
  GramJewelry: 3908,
  BidJewelry: 59245.28,
  IsHoliday: false,
};

const NOW = new Date('2026-12-10T04:00:00.000Z');

describe('GOLD_PRICE_URL', () => {
  it('addresses the endpoint that was measured', () => {
    expect(GOLD_PRICE_URL).toBe(
      'https://apicheckprice.huasengheng.com/api/Values/GetPriceSeacon',
    );
  });
});

describe('parseGoldQuote', () => {
  it('reads the association buying price, dated by its own update time', () => {
    expect(parseGoldQuote('GOLD965', 'association-bid', RECORDED, NOW)).toEqual({
      symbol: 'GOLD965',
      price: '60450.00',
      provider: GOLD_PROVIDER_ID,
      capturedAt: NOW.toISOString(),
      priceDate: '2026-12-10',
    });
  });

  it("never takes the shop's own price or the selling price instead", () => {
    const quote = parseGoldQuote('GOLD965', 'association-bid', RECORDED, NOW);
    expect(quote?.price).not.toBe('60520.00');
    expect(quote?.price).not.toBe('60650.00');
  });

  it('dates by the day the price was set, not the day it was fetched', () => {
    const yesterday = { ...RECORDED, LastUpdateAssociation: '2026-12-09T16:30:00' };
    expect(parseGoldQuote('GOLD965', 'association-bid', yesterday, NOW)?.priceDate).toBe(
      '2026-12-09',
    );
  });

  it('refuses a price source it does not know', () => {
    expect(parseGoldQuote('GOLD965', 'hsh-ask', RECORDED, NOW)).toBeNull();
    expect(parseGoldQuote('GOLD965', null, RECORDED, NOW)).toBeNull();
  });

  it.each([
    ['missing', undefined],
    ['zero', 0],
    ['negative', -1],
    ['a string', '60,450'],
  ])('refuses a %s price', (_label, value) => {
    expect(
      parseGoldQuote('GOLD965', 'association-bid', { ...RECORDED, BidAssociation: value }, NOW),
    ).toBeNull();
  });

  it('refuses a price it cannot date', () => {
    expect(
      parseGoldQuote(
        'GOLD965',
        'association-bid',
        { ...RECORDED, LastUpdateAssociation: 'today' },
        NOW,
      ),
    ).toBeNull();
  });

  it.each([null, 'nope', [], { something: 'else' }])('returns null for %j', (body) => {
    expect(parseGoldQuote('GOLD965', 'association-bid', body, NOW)).toBeNull();
  });
});
