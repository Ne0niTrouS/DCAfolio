import {
  bangkokDate,
  isPriceDateCurrent,
  maxPriceLagFor,
  type AssetClass,
  type MarketPrice,
} from '@dcafolio/shared';

import type { DataClient } from './client';

export type LatestPriceRow = {
  stock_id: string;
  symbol: string;
  price: string | number;
  provider: string;
  captured_at: string;
  price_date: string;
  is_stale: boolean;
  asset_class: AssetClass;
};

/**
 * Staleness is decided at read time, not only when the row was written.
 *
 * By the day the price describes rather than when it was fetched: an evening
 * read of today's close is current, yesterday's close stays current until
 * today's should exist, and Monday's close fetched on Wednesday is still
 * Monday's. If syncing stops, the date keeps moving and the price goes stale on
 * its own — `is_stale` can only make a price more suspect, never less.
 */
export function resolvePriceStatus(
  priceDate: string,
  isStale: boolean,
  now: Date = new Date(),
  assetClass: AssetClass = 'thai_stock',
): 'fresh' | 'stale' {
  if (isStale) return 'stale';

  const today = bangkokDate(now);
  if (today === null) return 'stale';

  return isPriceDateCurrent(priceDate, today, maxPriceLagFor(assetClass)) ? 'fresh' : 'stale';
}

export function mapLatestPrice(row: LatestPriceRow, now: Date = new Date()): MarketPrice {
  return {
    stockId: row.stock_id,
    symbol: row.symbol,
    price: typeof row.price === 'string' ? row.price : String(row.price),
    provider: row.provider,
    capturedAt: row.captured_at,
    priceDate: row.price_date,
    status: resolvePriceStatus(row.price_date, row.is_stale, now, row.asset_class),
  };
}

export async function fetchLatestPrices(
  client: DataClient,
  now: Date = new Date(),
): Promise<MarketPrice[]> {
  const { data, error } = await client
    .from('latest_market_prices')
    .select(
      'stock_id, symbol, price::text, provider, captured_at, price_date, is_stale, asset_class',
    );

  if (error) throw error;

  return (data as unknown as LatestPriceRow[]).map((row) => mapLatestPrice(row, now));
}

/** Indexes prices by stock id for the position lookup. */
export function byStockId(prices: MarketPrice[]): Map<string, MarketPrice> {
  return new Map(prices.map((price) => [price.stockId, price]));
}
