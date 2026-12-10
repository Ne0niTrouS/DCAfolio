// Source-independent rules for writing prices. Pure, so Vitest can hold them
// to account: the Edge Function itself cannot run under it.

/** Thailand keeps UTC+7 all year, with no daylight saving. */
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

/** The calendar day in Bangkok at that instant, `YYYY-MM-DD`, or null. */
export function bangkokDate(instant: Date): string | null {
  const time = instant.getTime();
  if (!Number.isFinite(time)) return null;
  return new Date(time + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Largest change against the previous stored price that is accepted as real.
 *
 * The SET moves at most 30% in a day, and gold and fund NAVs far less. A price
 * half again or half below the last one is far likelier to be a parse error —
 * a misplaced decimal point, the wrong unit — than a market, and a wrong price
 * written here becomes every profit figure downstream. A rejected price leaves
 * the previous one in place and is named in the sync log.
 */
export const MAX_PRICE_CHANGE_RATIO = 0.5;

/**
 * The band per asset class. Gold and a fund's NAV rarely move more than a few
 * percent between syncs; 20% still leaves room for a long gap between them.
 */
const MAX_CHANGE_BY_CLASS: Record<string, number> = {
  thai_stock: MAX_PRICE_CHANGE_RATIO,
  mutual_fund: 0.2,
  gold: 0.2,
};

export function maxChangeFor(assetClass: string): number {
  return MAX_CHANGE_BY_CLASS[assetClass] ?? MAX_PRICE_CHANGE_RATIO;
}

/** The calendar date `days` before `isoDate`, both `YYYY-MM-DD`. */
export function daysBefore(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

/**
 * Whether `price` may be stored, given the previous stored price.
 *
 * A ratio check, not money arithmetic, so plain numbers are fine here.
 */
export function priceIsPlausible(
  price: string,
  previous: string | null,
  maxChangeRatio: number = MAX_PRICE_CHANGE_RATIO,
): boolean {
  const next = Number(price);
  if (!Number.isFinite(next) || next <= 0) return false;

  const before = previous === null ? Number.NaN : Number(previous);
  // Nothing usable to compare with is not evidence against the new price.
  if (!Number.isFinite(before) || before <= 0) return true;

  return Math.abs(next - before) / before <= maxChangeRatio;
}

export type SyncStatus = 'success' | 'partial' | 'failed';

export function syncStatus(total: number, succeeded: number): SyncStatus {
  if (succeeded >= total) return 'success';
  return succeeded === 0 ? 'failed' : 'partial';
}

export type PriceFailure =
  | { symbol: string; reason: 'no-quote' }
  | { symbol: string; reason: 'not-configured' }
  | { symbol: string; reason: 'implausible'; price: string; previous: string };

/** One line for the sync log, naming each asset that was not priced and why. */
export function describeFailures(failures: readonly PriceFailure[]): string | null {
  if (failures.length === 0) return null;
  return failures
    .map((failure) => {
      switch (failure.reason) {
        case 'no-quote':
          return `${failure.symbol}: no quote`;
        case 'not-configured':
          return `${failure.symbol}: source not configured`;
        case 'implausible':
          return `${failure.symbol}: rejected ${failure.price} (previous ${failure.previous})`;
      }
    })
    .join('; ');
}
