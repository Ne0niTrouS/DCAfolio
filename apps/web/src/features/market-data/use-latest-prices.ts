import {
  PRICE_MAX_LAG_BUSINESS_DAYS,
  bangkokDate,
  isPriceDateCurrent,
  type MarketPrice,
} from '@dcafolio/shared';
import { useQuery } from '@tanstack/react-query';

import { queryKeys } from '@/lib/query-client';
import { supabase } from '@/lib/supabase';

export type LatestPriceRow = {
  stock_id: string;
  symbol: string;
  price: string | number;
  provider: string;
  captured_at: string;
  is_stale: boolean;
};

/**
 * Staleness is decided at read time, not only when the row was written.
 *
 * By the date the price belongs to rather than its age in minutes: an evening
 * reading of today's close is current, and yesterday's close stays current
 * until today's should exist. If the refresh job stops, the date keeps moving
 * and the price goes stale on its own — `is_stale` can only make a price more
 * suspect, never less.
 *
 * Until prices carry their own date, the Bangkok date of the capture stands in.
 */
export function resolvePriceStatus(
  capturedAt: string,
  isStale: boolean,
  now: Date = new Date(),
): 'fresh' | 'stale' {
  if (isStale) return 'stale';

  const priceDate = bangkokDate(capturedAt);
  const today = bangkokDate(now);
  if (priceDate === null || today === null) return 'stale';

  return isPriceDateCurrent(priceDate, today, PRICE_MAX_LAG_BUSINESS_DAYS) ? 'fresh' : 'stale';
}

export function mapLatestPrice(row: LatestPriceRow, now: Date = new Date()): MarketPrice {
  return {
    stockId: row.stock_id,
    symbol: row.symbol,
    price: typeof row.price === 'string' ? row.price : String(row.price),
    provider: row.provider,
    capturedAt: row.captured_at,
    status: resolvePriceStatus(row.captured_at, row.is_stale, now),
  };
}

export async function fetchLatestPrices(): Promise<MarketPrice[]> {
  const { data, error } = await supabase
    .from('latest_market_prices')
    .select('stock_id, symbol, price::text, provider, captured_at, is_stale');

  if (error) throw error;

  const now = new Date();
  return (data as unknown as LatestPriceRow[]).map((row) => mapLatestPrice(row, now));
}

/**
 * The browser never calls a market-data provider directly: it reads the cache
 * the Edge Function writes. That keeps API secrets server-side and keeps the
 * dashboard working when the provider is down.
 */
export function useLatestPrices() {
  return useQuery({
    queryKey: queryKeys.marketPrices,
    queryFn: fetchLatestPrices,
    staleTime: 60_000,
  });
}

/** Indexes prices by stock id for the position lookup. */
export function byStockId(prices: MarketPrice[]): Map<string, MarketPrice> {
  return new Map(prices.map((price) => [price.stockId, price]));
}
