import { describe, expect, it, vi } from 'vitest';

import { readFileSync } from 'node:fs';

import { firstAvailable } from '../functions/_shared/prices.ts';
import { navFileUrl, parseScbamNav, SCBAM_PROVIDER_ID } from '../functions/_shared/scbam.ts';

/** Recorded from www.scbam.com on 2026-12-14, trimmed to the last ten NAV dates. */
const recorded = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));

const NOW = new Date('2026-12-14T08:00:00.000Z');

/** One row as the file spells it; AsOfDate is Bangkok midnight in epoch ms. */
function row(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    AsOfDate: '/Date(1796749200000)/', // 2026-12-09, Bangkok
    Portfolio: 'SCBS&P500A',
    NAV_U: 36.2868,
    NAV: 11914596214.16,
    Bid: 36.2759,
    Offer: 36.4792,
    ...overrides,
  };
}

describe('navFileUrl', () => {
  it('names the fund file the SCBAM site itself loads', () => {
    expect(navFileUrl('SCBSP500A')).toBe(
      'https://www.scbam.com/funddata/navinc/NAVINC_SCBSP500A.json',
    );
    expect(navFileUrl('SCBNDQ(A)')).toBe(
      'https://www.scbam.com/funddata/navinc/NAVINC_SCBNDQ(A).json',
    );
  });

  it.each([null, '', '../secret', 'SCB/X', 'SCBS&P500A', 'A B'])(
    'refuses %j rather than build a path from it',
    (code) => {
      expect(navFileUrl(code)).toBeNull();
    },
  );
});

describe('parseScbamNav — recorded responses', () => {
  it('reads the newest SCBS&P500A NAV, the one the SCB app showed', () => {
    expect(
      parseScbamNav('SCBS&P500A', 'SCBS&P500A', recorded('scbam-navinc-scbsp500a'), NOW),
    ).toEqual({
      symbol: 'SCBS&P500A',
      price: '36.2868',
      provider: SCBAM_PROVIDER_ID,
      capturedAt: NOW.toISOString(),
      priceDate: '2026-12-09',
    });
  });

  it('reads the newest SCBNDQ(A) NAV', () => {
    expect(
      parseScbamNav('SCBNDQ(A)', 'SCBNDQ(A)', recorded('scbam-navinc-scbndq-a'), NOW),
    ).toMatchObject({ price: '15.1716', priceDate: '2026-12-09' });
  });

  it('refuses a file that belongs to another class', () => {
    // A wrong code in the register would otherwise price one fund at another's NAV.
    expect(
      parseScbamNav('SCBS&P500A', 'SCBS&P500A', recorded('scbam-navinc-scbndq-a'), NOW),
    ).toBeNull();
  });
});

describe('parseScbamNav — shape', () => {
  it('takes the newest date whatever order the rows arrive in', () => {
    const older = row({ AsOfDate: '/Date(1796662800000)/', NAV_U: 36.2759 }); // 2026-12-08
    expect(parseScbamNav('X', 'SCBS&P500A', [row(), older], NOW)).toMatchObject({
      price: '36.2868',
      priceDate: '2026-12-09',
    });
  });

  it('matches the class without regard to case or spacing', () => {
    expect(
      parseScbamNav('X', 'scbs&p500a', [row({ Portfolio: ' SCBS&P500A ' })], NOW),
    ).not.toBeNull();
  });

  it('reads the date in Bangkok, not UTC', () => {
    // 00:00 in Bangkok is 17:00 the day before in UTC.
    expect(parseScbamNav('X', 'SCBS&P500A', [row()], NOW)?.priceDate).toBe('2026-12-09');
  });

  it('accepts a date written with an offset suffix', () => {
    expect(
      parseScbamNav('X', 'SCBS&P500A', [row({ AsOfDate: '/Date(1796749200000+0700)/' })], NOW)
        ?.priceDate,
    ).toBe('2026-12-09');
  });

  it('rounds a NAV carrying float noise to four decimals', () => {
    expect(
      parseScbamNav('X', 'SCBS&P500A', [row({ NAV_U: 36.286799999999 })], NOW)?.price,
    ).toBe('36.2868');
  });

  it.each([
    ['a zero NAV', { NAV_U: 0 }],
    ['a negative NAV', { NAV_U: -1 }],
    ['a NAV as text', { NAV_U: '36.28' }],
    ['a missing NAV', { NAV_U: undefined }],
    ['an unreadable date', { AsOfDate: '2026-12-09' }],
    ['a missing date', { AsOfDate: null }],
  ])('skips a row with %s', (_label, overrides) => {
    expect(parseScbamNav('X', 'SCBS&P500A', [row(overrides)], NOW)).toBeNull();
  });

  it('falls back to an older readable row when the newest is unreadable', () => {
    const older = row({ AsOfDate: '/Date(1796662800000)/', NAV_U: 36.2759 });
    const broken = row({ NAV_U: null });
    expect(parseScbamNav('X', 'SCBS&P500A', [older, broken], NOW)).toMatchObject({
      price: '36.2759',
      priceDate: '2026-12-08',
    });
  });

  it.each([null, {}, 'html', 42, [], [null], [[1]]])('returns null for %j', (payload) => {
    expect(parseScbamNav('X', 'SCBS&P500A', payload, NOW)).toBeNull();
  });
});

describe('firstAvailable', () => {
  const quote = (provider: string, priceDate: string) => ({
    symbol: 'X',
    price: '1.0000',
    provider,
    capturedAt: NOW.toISOString(),
    priceDate,
  });

  it('always takes SCBAM when it answers, even when the SEC has a later date', async () => {
    // The owner's choice, 2026-12-18: SCBAM's figure is the one the SCB app shows.
    const sec = vi.fn(async () => quote('sec', '2026-12-16'));
    const picked = await firstAvailable(async () => quote('scbam', '2026-12-15'), sec);

    expect(picked?.provider).toBe('scbam');
  });

  it('does not ask the SEC at all when SCBAM answers', async () => {
    const sec = vi.fn(async () => quote('sec', '2026-12-14'));
    await firstAvailable(async () => quote('scbam', '2026-12-15'), sec);

    expect(sec).not.toHaveBeenCalled();
  });

  it('falls back to the SEC when SCBAM has nothing', async () => {
    const picked = await firstAvailable(
      async () => null,
      async () => quote('sec', '2026-12-14'),
    );

    expect(picked?.provider).toBe('sec');
  });

  it('has nothing when neither source answers', async () => {
    expect(
      await firstAvailable(
        async () => null,
        async () => null,
      ),
    ).toBeNull();
  });
});
