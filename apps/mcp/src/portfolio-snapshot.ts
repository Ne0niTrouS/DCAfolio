import { computePortfolio, type Portfolio } from '@dcafolio/calculation';
import {
  fetchDividends,
  fetchLatestPrices,
  fetchTransactions,
  toPositionInputs,
  type DataClient,
} from '@dcafolio/data';
import type { DividendWithStock, MarketPrice, TransactionWithStock } from '@dcafolio/shared';

export type Snapshot = {
  transactions: TransactionWithStock[];
  prices: MarketPrice[];
  dividends: DividendWithStock[];
  portfolio: Portfolio;
};

/** The same three reads and the same calculation the dashboard makes. */
export async function loadSnapshot(client: DataClient, now: Date): Promise<Snapshot> {
  const [transactions, prices, dividends] = await Promise.all([
    fetchTransactions(client),
    fetchLatestPrices(client, now),
    fetchDividends(client),
  ]);
  const portfolio = computePortfolio(toPositionInputs(transactions, prices, dividends));
  return { transactions, prices, dividends, portfolio };
}
