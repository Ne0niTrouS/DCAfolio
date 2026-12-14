// DCAfolio — mutual-fund NAV from SCB Asset Management's own site.
//
// Pure: no fetch, no Deno globals, so `supabase/tests/scbam.test.ts` can hold
// it to a recorded response.
//
// READ THIS BEFORE TRUSTING THE DATA. This is the file scbam.com loads to draw
// its own fund pages, not an offered API, and its terms forbid reuse for
// commercial purposes without written permission. DCAfolio uses it as an
// accepted risk recorded in context.md §8.5: personal, server-side only, once
// per sync, never republished. It is a second source beside the SEC, which
// publishes the same NAV a day or more later; anything unexpected parses to
// null and the SEC's price stands.

import { bangkokDate } from './prices.ts';

export const SCBAM_PROVIDER_ID = 'scbam';

const NAV_FILE_BASE = 'https://www.scbam.com/funddata/navinc/';

export type Quote = {
  symbol: string;
  price: string;
  provider: string;
  capturedAt: string;
  priceDate: string;
};

/**
 * The site's file code: the class name without `&` (SCBS&P500A → SCBSP500A).
 * Held in the register rather than derived, and checked here as well as by
 * the database, because it becomes part of a URL.
 */
const FILE_CODE = /^[A-Za-z0-9()_-]+$/;

export function navFileUrl(code: string | null): string | null {
  if (!code || !FILE_CODE.test(code)) return null;
  return `${NAV_FILE_BASE}NAVINC_${code}.json`;
}

/** `/Date(1796749200000)/`, optionally with an offset suffix: epoch milliseconds. */
const DOTNET_DATE = /^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/;

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function navDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = DOTNET_DATE.exec(value);
  // Stamped at Bangkok midnight, which is the previous day in UTC.
  return match ? bangkokDate(new Date(Number(match[1]))) : null;
}

/**
 * NAV per unit (`NAV_U`) of the requested class, for its newest date.
 *
 * Every row must name that class: a wrong file code in the register would
 * otherwise price one fund at another's NAV.
 */
export function parseScbamNav(
  symbol: string,
  fundClass: string,
  payload: unknown,
  now: Date,
): Quote | null {
  if (!Array.isArray(payload)) return null;
  const wanted = fundClass.trim().toLowerCase();

  let best: { date: string; value: number } | null = null;

  for (const item of payload) {
    const row = record(item);
    if (!row) continue;

    const portfolio = typeof row['Portfolio'] === 'string' ? row['Portfolio'].trim() : '';
    if (portfolio.toLowerCase() !== wanted) continue;

    const value = row['NAV_U'];
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;

    const date = navDate(row['AsOfDate']);
    if (!date) continue;

    if (!best || date > best.date) best = { date, value };
  }

  if (!best) return null;

  return {
    symbol,
    // NAV is published to four decimals; this also repairs float artefacts.
    price: best.value.toFixed(4),
    provider: SCBAM_PROVIDER_ID,
    capturedAt: now.toISOString(),
    priceDate: best.date,
  };
}
