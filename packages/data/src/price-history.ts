import type { HoldingHistory } from '@dcafolio/calculation';
import type { TransactionWithStock } from '@dcafolio/shared';

import type { DataClient } from './client';
import { fetchAll } from './fetch-all';

export type PriceHistoryRow = {
  stock_id: string;
  price_date: string;
  price: string | number;
  provider: string;
  captured_at: string;
};

/**
 * Shapes purchases and stored prices into what `valueSeries` reads.
 *
 * A day can hold a price from more than one source — Yahoo and a manual entry,
 * say. The one captured last stands, which is the same rule the latest-price
 * view applies, so the chart's last point agrees with the figures above it.
 */
export function toHoldingHistories(
  transactions: readonly TransactionWithStock[],
  prices: readonly PriceHistoryRow[],
): HoldingHistory[] {
  const latestByDay = new Map<string, Map<string, { price: string; capturedAt: string }>>();
  for (const row of prices) {
    const days = latestByDay.get(row.stock_id) ?? new Map();
    const current = days.get(row.price_date);
    if (!current || row.captured_at > current.capturedAt) {
      days.set(row.price_date, {
        price: typeof row.price === 'string' ? row.price : String(row.price),
        capturedAt: row.captured_at,
      });
    }
    latestByDay.set(row.stock_id, days);
  }

  const holdings = new Map<string, HoldingHistory>();
  for (const transaction of transactions) {
    const holding = holdings.get(transaction.stockId) ?? {
      stockId: transaction.stockId,
      purchases: [],
      prices: [...(latestByDay.get(transaction.stockId) ?? new Map()).entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([priceDate, entry]) => ({ priceDate, price: entry.price })),
    };
    holdings.set(transaction.stockId, {
      ...holding,
      purchases: [
        ...holding.purchases,
        {
          purchaseDate: transaction.purchaseDate,
          investedAmount: transaction.investedAmount,
          shares: transaction.shares,
        },
      ],
    });
  }

  return [...holdings.values()];
}

export async function fetchPriceHistory(
  client: DataClient,
  stockIds: readonly string[],
): Promise<PriceHistoryRow[]> {
  // One row per asset per day reaches 1,000 within months, and the newest rows
  // are the ones a single page would drop.
  const rows = await fetchAll((from, to) =>
    client
      .from('market_prices')
      .select('stock_id, price_date, price::text, provider, captured_at')
      .in('stock_id', [...stockIds])
      .order('price_date', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to),
  );
  return rows as unknown as PriceHistoryRow[];
}
