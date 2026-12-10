import { averageCost, netAmounts, pricePerShare, sumMoney } from '@dcafolio/calculation';
import type { DividendWithStock, TransactionWithStock } from '@dcafolio/shared';

/**
 * The shape both export formats share.
 *
 * Values are raw decimal strings, not display-formatted: an export must
 * re-import cleanly into a spreadsheet, and thousands separators or a ฿ prefix
 * would turn every number into text.
 */
export type ExportRow = {
  date: string;
  stock: string;
  investedAmount: string;
  shares: string;
  pricePerShare: string;
};

export const EXPORT_COLUMNS = [
  'Date',
  'Stock',
  'Invested Amount',
  'Shares',
  'Price / Share',
] as const;

export function toExportRows(transactions: TransactionWithStock[]): ExportRow[] {
  return transactions.map((transaction) => ({
    date: transaction.purchaseDate,
    stock: transaction.stock.symbol,
    investedAmount: transaction.investedAmount,
    shares: transaction.shares,
    pricePerShare: pricePerShare(transaction.investedAmount, transaction.shares) ?? '',
  }));
}

export type ExportSummary = {
  totalInvested: string;
  /** `null` across several assets: shares, units and baht-weight do not add up. */
  totalShares: string | null;
  /** `null` across several assets, and when nothing was bought. */
  averageCost: string | null;
  transactionCount: number;
  dividendIncome: string;
};

/** Computed by the calculation package, never re-derived here. */
export function summarise(
  transactions: TransactionWithStock[],
  dividends: readonly DividendWithStock[] = [],
): ExportSummary {
  const { totalInvested, totalShares } = netAmounts(transactions);
  // A quantity and an average cost describe one asset. Across several, the sum
  // has no unit and the "average" is the price of nothing that exists.
  const oneAsset = new Set(transactions.map((transaction) => transaction.stockId)).size <= 1;

  return {
    totalInvested,
    totalShares: oneAsset ? totalShares : null,
    averageCost: oneAsset ? averageCost(totalInvested, totalShares) : null,
    transactionCount: transactions.length,
    dividendIncome: sumMoney(
      dividends.map((dividend) => dividend.amount),
      'dividend',
    ),
  };
}
