// DCAfolio — mutual-fund NAV parsing (SEC Open API v2).
//
// Pure: no fetch, no Deno globals, so `supabase/tests/sec.test.ts` can hold it
// to account. The API is official and documented (context.md §8.3) and needs a
// subscription key, held as the SEC_API_KEY Edge Function secret.
//
// NOT YET CHECKED AGAINST A LIVE RESPONSE: no key was available when this was
// written. The request parameters and field names come from the SEC's field
// list and an open-source client of the same API. Anything unexpected parses
// to null, so a mismatch costs a missing price, never a wrong one.

export const SEC_PROVIDER_ID = 'sec';

const NAV_ENDPOINT = 'https://api.sec.or.th/v2/fund/daily-info/nav';

export const SEC_KEY_HEADER = 'Ocp-Apim-Subscription-Key';

/** NAV is published the business day after the date it describes. */
export const NAV_LOOKBACK_DAYS = 10;

export type Quote = {
  symbol: string;
  price: string;
  provider: string;
  capturedAt: string;
  priceDate: string;
};

const ISO_DATE = /^(\d{4}-\d{2}-\d{2})/;
const PROJ_ID = /^[A-Za-z0-9_-]+$/;

/** `M0000_2560:A` → proj_id and fund class; a bare proj_id is the main class. */
export function parseFundSymbol(
  value: string | null,
): { projId: string; fundClass: string } | null {
  if (!value) return null;
  const [projId = '', fundClass = 'main'] = value.split(':');
  if (!PROJ_ID.test(projId) || fundClass.trim() === '') return null;
  return { projId, fundClass: fundClass.trim() };
}

export function navUrl(projId: string, startDate: string, endDate: string): string {
  const params = new URLSearchParams({
    proj_id: projId,
    start_nav_date: startDate,
    end_nav_date: endDate,
  });
  return `${NAV_ENDPOINT}?${params.toString()}`;
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function itemsOf(payload: unknown): unknown[] | null {
  if (Array.isArray(payload)) return payload;
  const items = record(payload)?.['items'];
  return Array.isArray(items) ? items : null;
}

function sameClass(row: Record<string, unknown>, fundClass: string): boolean {
  const name = typeof row['fund_class_name'] === 'string' ? row['fund_class_name'].trim() : '';
  const wanted = fundClass.toLowerCase();
  // A fund without unit classes may report its one class as "main" or blank.
  return name.toLowerCase() === wanted || (wanted === 'main' && name === '');
}

/**
 * NAV per unit (`last_val`) of the requested class, for its newest NAV date.
 *
 * Valued at NAV rather than the redemption price, as the owner decided for
 * now; `buy_price` is the alternative and arrives in the same row.
 */
export function parseNavQuote(
  symbol: string,
  fundClass: string,
  payload: unknown,
  now: Date,
): Quote | null {
  const items = itemsOf(payload);
  if (!items) return null;

  let best: { date: string; value: number } | null = null;

  for (const item of items) {
    const row = record(item);
    if (!row || !sameClass(row, fundClass)) continue;

    const value = row['last_val'];
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;

    const date = typeof row['nav_date'] === 'string' ? ISO_DATE.exec(row['nav_date'])?.[1] : null;
    if (!date) continue;

    if (!best || date > best.date) best = { date, value };
  }

  if (!best) return null;

  return {
    symbol,
    // NAV is published to four decimals; this also repairs float artefacts.
    price: best.value.toFixed(4),
    provider: SEC_PROVIDER_ID,
    capturedAt: now.toISOString(),
    priceDate: best.date,
  };
}
