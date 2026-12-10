// DCAfolio — validation for a price the owner types in.
//
// Pure, so `supabase/tests/manual-price.test.ts` can hold it to account. This
// is the authoritative check: the browser validates the same rules for quick
// feedback, but only what passes here is written.

export const MANUAL_PROVIDER_ID = 'manual';

/** `numeric(18, 4)`: up to 14 digits before the point and 4 after. */
const PRICE = /^\d{1,14}(\.\d{1,4})?$/;
const PRICE_ANY_DECIMALS = /^\d{1,14}(\.\d+)?$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type ManualPrice = { stockId: string; priceDate: string; price: string };

export type ManualPriceResult =
  | { ok: true; value: ManualPrice }
  | { ok: false; error: string };

function isRealDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value);
}

export function validateManualPrice(input: unknown, today: string): ManualPriceResult {
  const body =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : null;
  const stockId = typeof body?.['stockId'] === 'string' ? body['stockId'].trim() : '';
  if (!stockId) return { ok: false, error: 'error.generic' };

  const rawPrice = typeof body?.['price'] === 'string' ? body['price'] : '';
  // "60,450.00" is how a price is read off a shop's board.
  const price = rawPrice.replace(/,/g, '').trim();
  if (price === '') return { ok: false, error: 'manualPrice.priceRequired' };
  if (!PRICE_ANY_DECIMALS.test(price) || Number(price) <= 0) {
    return { ok: false, error: 'manualPrice.pricePositive' };
  }
  if (!PRICE.test(price)) return { ok: false, error: 'manualPrice.priceDecimals' };

  const priceDate = typeof body?.['priceDate'] === 'string' ? body['priceDate'].trim() : '';
  if (!isRealDate(priceDate)) return { ok: false, error: 'manualPrice.dateRequired' };
  // ISO dates compare correctly as strings.
  if (priceDate > today) return { ok: false, error: 'manualPrice.dateFuture' };

  return { ok: true, value: { stockId, priceDate, price } };
}
