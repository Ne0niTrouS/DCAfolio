// DCAfolio — gold price parsing (Hua Seng Heng price API).
//
// Pure: no fetch, no Deno globals, so `supabase/tests/gold.test.ts` can hold
// it to a recorded response.
//
// READ THIS BEFORE TRUSTING THE DATA. The endpoint is not offered as a public
// API and the site's terms forbid reuse without written permission. DCAfolio
// uses it as an accepted risk recorded in context.md §8.2: server-side only,
// once a day, never republished. Anything unexpected parses to null, which
// leaves the previous price in place rather than writing a guess.

export const GOLD_PROVIDER_ID = 'huasengheng';

export const GOLD_PRICE_URL = 'https://apicheckprice.huasengheng.com/api/Values/GetPriceSeacon';

export type Quote = {
  symbol: string;
  price: string;
  provider: string;
  capturedAt: string;
  priceDate: string;
};

/**
 * Which published price a register row is valued at.
 *
 * Only the Gold Traders Association buying price is used: it is what a shop
 * pays when the owner sells, so a holding is never valued at a price it could
 * not be sold for. The update times are Bangkok local time with no offset.
 */
const PRICE_FIELDS: Record<string, { price: string; updatedAt: string }> = {
  'association-bid': { price: 'BidAssociation', updatedAt: 'LastUpdateAssociation' },
};

const LOCAL_DATE = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}/;

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function parseGoldQuote(
  symbol: string,
  providerSymbol: string | null,
  payload: unknown,
  now: Date,
): Quote | null {
  const fields = providerSymbol ? PRICE_FIELDS[providerSymbol] : undefined;
  const body = record(payload);
  if (!fields || !body) return null;

  const price = body[fields.price];
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return null;

  const updatedAt = body[fields.updatedAt];
  const date = typeof updatedAt === 'string' ? LOCAL_DATE.exec(updatedAt)?.[1] : undefined;
  if (!date) return null;

  return {
    symbol,
    price: price.toFixed(2),
    provider: GOLD_PROVIDER_ID,
    capturedAt: now.toISOString(),
    priceDate: date,
  };
}
