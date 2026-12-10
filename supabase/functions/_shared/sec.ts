// DCAfolio — mutual-fund NAV parsing (SEC Open API v2).
//
// Pure: no fetch, no Deno globals, so `supabase/tests/sec.test.ts` can hold it
// to account. The API is official and documented (context.md §8.3) and needs a
// subscription key, held as the SEC_API_KEY Edge Function secret.
//
// Checked against the live API on 2026-12-10; supabase/tests/fixtures holds the
// responses recorded that day. Anything unexpected still parses to null, so a
// change on the SEC's side costs a missing price, never a wrong one.

export const SEC_PROVIDER_ID = 'sec';

const NAV_ENDPOINT = 'https://api.sec.or.th/v2/fund/daily-info/nav';

export const SEC_KEY_HEADER = 'Ocp-Apim-Subscription-Key';

/**
 * How far back to ask for NAVs. Normally the SEC publishes a NAV two days
 * after its date, but on 2026-12-10 the newest NAV of every fund checked was
 * 2026-11-25, fifteen days behind. A short window then finds nothing at all;
 * 45 days of one class stays well inside one 100-row page.
 */
export const NAV_LOOKBACK_DAYS = 45;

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

/**
 * One class of one project. Without the class filter a fund with several
 * classes fills the first 100-row page with its oldest days, oldest first, and
 * the newest NAV — the one wanted — does not arrive. A fund without classes
 * ("main") is asked for as a whole.
 */
export function navUrl(
  projId: string,
  fundClass: string,
  startDate: string,
  endDate: string,
): string {
  const params = new URLSearchParams({ proj_id: projId });
  if (fundClass.toLowerCase() !== 'main') params.set('fund_class_name', fundClass);
  params.set('start_nav_date', startDate);
  params.set('end_nav_date', endDate);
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
