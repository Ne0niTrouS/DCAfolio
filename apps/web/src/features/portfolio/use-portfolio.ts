import { computePortfolio } from '@dcafolio/calculation';
import { toPositionInputs } from '@dcafolio/data';
import { useMemo } from 'react';

import { useDividends } from '@/features/dividends/queries';
import { useLatestPrices } from '@/features/market-data/use-latest-prices';
import { useTransactions } from '@/features/transactions/queries';

/**
 * Transactions plus cached prices, through `@dcafolio/calculation`. All
 * arithmetic stays there and all shaping in `@dcafolio/data`, so no component
 * ever does financial maths.
 */
export function usePortfolio() {
  const transactionsQuery = useTransactions();
  const pricesQuery = useLatestPrices();
  const dividendsQuery = useDividends();

  const transactions = useMemo(() => transactionsQuery.data ?? [], [transactionsQuery.data]);
  const prices = useMemo(() => pricesQuery.data ?? [], [pricesQuery.data]);
  const dividends = useMemo(() => dividendsQuery.data ?? [], [dividendsQuery.data]);

  const portfolio = useMemo(
    () => computePortfolio(toPositionInputs(transactions, prices, dividends)),
    [transactions, prices, dividends],
  );

  return {
    portfolio,
    transactions,
    // Only the transaction query gates the page. A market-data failure must
    // degrade the display, never blank the dashboard.
    isLoading: transactionsQuery.isLoading,
    error: transactionsQuery.error,
    refetch: transactionsQuery.refetch,
    pricesFailed: pricesQuery.isError,
    isEmpty: !transactionsQuery.isLoading && transactions.length === 0,
  };
}
