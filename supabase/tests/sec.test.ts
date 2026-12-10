import { describe, expect, it } from 'vitest';

import { readFileSync } from 'node:fs';

import {
  NAV_LOOKBACK_DAYS,
  navUrl,
  parseFundSymbol,
  parseNavQuote,
  SEC_PROVIDER_ID,
} from '../functions/_shared/sec.ts';

/** Recorded from the live API on 2026-12-10, trimmed to the last three NAV dates. */
const recorded = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));

/**
 * Shaped from the field list the SEC publishes for the NAV response and from
 * an open-source client of the same API. NOT recorded from a live response:
 * no subscription key was available when this was written. Every parse falls
 * back to null, so a shape that differs in production costs a missing price,
 * never a wrong one.
 */
function nav(items: unknown[]): unknown {
  return { items };
}

const NOW = new Date('2026-12-10T04:00:00.000Z');

const MAIN_ROW = {
  proj_id: 'M0000_2560',
  unique_id: 'C0000000000',
  fund_class_name: 'main',
  nav_date: '2026-12-09',
  net_asset: 1234567890.12,
  last_val: 12.3456,
  sell_price: 12.3456,
  buy_price: 12.3456,
  last_upd_date: '2026-12-10T09:30:00',
};

describe('parseFundSymbol', () => {
  it('splits the proj_id from the fund class', () => {
    expect(parseFundSymbol('M0000_2560:main')).toEqual({
      projId: 'M0000_2560',
      fundClass: 'main',
    });
    expect(parseFundSymbol('M0000_2560:A')).toEqual({ projId: 'M0000_2560', fundClass: 'A' });
  });

  it('treats a missing class as the main class', () => {
    expect(parseFundSymbol('M0000_2560')).toEqual({ projId: 'M0000_2560', fundClass: 'main' });
  });

  it.each([null, '', ':main', 'has space:main'])('refuses %j', (value) => {
    expect(parseFundSymbol(value)).toBeNull();
  });
});

describe('navUrl', () => {
  it('asks for one class of one project over a window of NAV dates', () => {
    // Measured: without the class filter a fund with nine classes fills the
    // first 100-row page with its oldest days, and the newest NAV is the part
    // that does not arrive.
    expect(navUrl('M0643_2555', 'SCBS&P500A', '2026-10-26', '2026-12-10')).toBe(
      'https://api.sec.or.th/v2/fund/daily-info/nav?proj_id=M0643_2555&fund_class_name=SCBS%26P500A&start_nav_date=2026-10-26&end_nav_date=2026-12-10',
    );
  });

  it('leaves a single-class fund unfiltered', () => {
    expect(navUrl('M0698_2569', 'main', '2026-10-26', '2026-12-10')).toBe(
      'https://api.sec.or.th/v2/fund/daily-info/nav?proj_id=M0698_2569&start_nav_date=2026-10-26&end_nav_date=2026-12-10',
    );
  });

  it('looks back far enough to reach a NAV the SEC publishes late', () => {
    // On 2026-12-10 the newest NAV of every fund checked was 2026-11-25:
    // fifteen days behind. A ten-day window found nothing at all.
    expect(NAV_LOOKBACK_DAYS).toBeGreaterThanOrEqual(30);
  });
});

describe('parseNavQuote against recorded responses', () => {
  it('reads SCBS&P500A at its newest NAV date', () => {
    expect(
      parseNavQuote('SCBS&P500A', 'SCBS&P500A', recorded('sec-nav-scbsp500a'), NOW),
    ).toEqual({
      symbol: 'SCBS&P500A',
      price: '35.9581',
      provider: SEC_PROVIDER_ID,
      capturedAt: NOW.toISOString(),
      priceDate: '2026-11-25',
    });
  });

  it('reads SCBNDQ(A) at its newest NAV date', () => {
    const quote = parseNavQuote('SCBNDQ(A)', 'SCBNDQ(A)', recorded('sec-nav-scbndq-a'), NOW);
    expect(quote).toMatchObject({ price: '14.7345', priceDate: '2026-11-25' });
  });
});

describe('parseNavQuote', () => {
  it('reads NAV per unit for the newest NAV date', () => {
    const body = nav([
      { ...MAIN_ROW, nav_date: '2026-12-08', last_val: 12.1 },
      MAIN_ROW,
      { ...MAIN_ROW, nav_date: '2026-12-05', last_val: 11.9 },
    ]);

    expect(parseNavQuote('SCBS&P500A', 'main', body, NOW)).toEqual({
      symbol: 'SCBS&P500A',
      price: '12.3456',
      provider: SEC_PROVIDER_ID,
      capturedAt: NOW.toISOString(),
      priceDate: '2026-12-09',
    });
  });

  it('keeps only the requested class of a fund that has several', () => {
    const body = nav([
      { ...MAIN_ROW, fund_class_name: 'A', last_val: 10.5 },
      { ...MAIN_ROW, fund_class_name: 'E', last_val: 10.7 },
    ]);

    expect(parseNavQuote('X', 'A', body, NOW)?.price).toBe('10.5000');
    expect(parseNavQuote('X', 'a', body, NOW)?.price).toBe('10.5000');
  });

  it('accepts the items as a bare array', () => {
    expect(parseNavQuote('X', 'main', [MAIN_ROW], NOW)?.price).toBe('12.3456');
  });

  it('dates the NAV by its NAV date, even when published a day later', () => {
    expect(parseNavQuote('X', 'main', nav([MAIN_ROW]), NOW)?.priceDate).toBe('2026-12-09');
  });

  it('skips a row it cannot read rather than failing the fund', () => {
    const body = nav([MAIN_ROW, { ...MAIN_ROW, nav_date: '2026-12-10', last_val: 'n/a' }]);
    expect(parseNavQuote('X', 'main', body, NOW)?.priceDate).toBe('2026-12-09');
  });

  it.each([
    ['no rows', nav([])],
    ['no row for that class', nav([{ ...MAIN_ROW, fund_class_name: 'A' }])],
    ['a zero NAV', nav([{ ...MAIN_ROW, last_val: 0 }])],
    ['an undated row', nav([{ ...MAIN_ROW, nav_date: null }])],
    ['an unexpected shape', { message: 'Access denied' }],
    ['null', null],
  ])('returns null for %s', (_label, body) => {
    expect(parseNavQuote('X', 'main', body, NOW)).toBeNull();
  });
});
