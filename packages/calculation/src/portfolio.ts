import type { AssetClass, AssetUnit, PriceStatus } from '@dcafolio/shared';

import { dcaPerMonth } from './dca';
import {
  add,
  parseDecimal,
  roundMoney,
  roundShares,
  type Decimal,
  type NumericInput,
} from './decimal';
import {
  allocationPercent,
  averageCost,
  currentValue,
  netAmounts,
  profitLoss,
  returnPercent,
} from './primitives';

export type PurchaseInput = {
  /** ISO calendar date, `YYYY-MM-DD`. */
  purchaseDate: string;
  investedAmount: string;
  shares: string;
};

export type DividendInput = {
  /** ISO calendar date, `YYYY-MM-DD`. */
  payDate: string;
  /** Net cash received, THB. */
  amount: string;
};

export type PriceInput = {
  price: string;
  provider: string;
  capturedAt: string;
  /** Business day the price describes, `YYYY-MM-DD`. */
  priceDate: string;
  status: Exclude<PriceStatus, 'missing'>;
};

export type PositionInput = {
  stockId: string;
  symbol: string;
  nameTh: string;
  /** Carried through for display and allocation by class; no formula reads it. */
  assetClass: AssetClass;
  unit: AssetUnit;
  transactions: readonly PurchaseInput[];
  /** Income only: never changes quantity or cost. Absent means none recorded. */
  dividends?: readonly DividendInput[];
  /** `null` when the market-data cache holds nothing for this stock. */
  price: PriceInput | null;
};

export type Position = {
  stockId: string;
  symbol: string;
  nameTh: string;
  assetClass: AssetClass;
  unit: AssetUnit;
  transactionCount: number;
  totalInvested: string;
  totalShares: string;
  averageCost: string | null;
  currentPrice: string | null;
  currentValue: string | null;
  profitLoss: string | null;
  returnPercent: number | null;
  /** Net dividends received. */
  dividendIncome: string;
  /** `profitLoss + dividendIncome`; `null` without a price. */
  totalReturn: string | null;
  /** `totalReturn / totalInvested × 100`. */
  totalReturnPercent: number | null;
  /** Filled in by `computePortfolio`; `null` on a standalone position. */
  allocationPercent: number | null;
  priceStatus: PriceStatus;
  provider: string | null;
  priceCapturedAt: string | null;
  priceDate: string | null;
};

export type Portfolio = {
  positions: Position[];
  totalInvested: string;
  /**
   * Cost of the positions that have a price — what `currentValue` is measured
   * against. Equals `totalInvested` unless pricing is incomplete.
   */
  pricedInvested: string;
  totalShares: string;
  currentValue: string | null;
  profitLoss: string | null;
  returnPercent: number | null;
  /** Every dividend received, whether or not the position has a price. */
  dividendIncome: string;
  /**
   * Price gain plus dividends, over the positions that have a price — the
   * same positions `profitLoss` covers, so the two parts describe one set.
   */
  totalReturn: string | null;
  /** `totalReturn / pricedInvested × 100`. */
  totalReturnPercent: number | null;
  dcaPerMonth: string | null;
  transactionCount: number;
  /**
   * True when at least one position has no usable price. The UI must then
   * label the portfolio value as partial rather than complete.
   */
  hasIncompletePricing: boolean;
};

function sumMoney(amounts: readonly NumericInput[], field: string): string {
  return roundMoney(
    amounts.reduce<Decimal>(
      (sum, amount) => add(sum, parseDecimal(amount, field)),
      parseDecimal('0'),
    ),
  );
}

/** `profit + dividends`, or null when there is no profit figure to add to. */
function withDividends(profit: string | null, dividends: string): string | null {
  return profit === null ? null : roundMoney(add(profit, dividends));
}

/** Aggregates every purchase of one stock into a single position. */
export function computePosition(input: PositionInput): Position {
  const { totalInvested, totalShares } = netAmounts(input.transactions);
  const price = input.price?.price ?? null;
  const value = currentValue(totalShares, price);
  const profit = profitLoss(value, totalInvested);
  const dividendIncome = sumMoney(
    (input.dividends ?? []).map((dividend) => dividend.amount),
    'dividend',
  );
  const totalReturn = withDividends(profit, dividendIncome);

  return {
    stockId: input.stockId,
    symbol: input.symbol,
    nameTh: input.nameTh,
    assetClass: input.assetClass,
    unit: input.unit,
    transactionCount: input.transactions.length,
    totalInvested,
    totalShares,
    averageCost: averageCost(totalInvested, totalShares),
    currentPrice: price,
    currentValue: value,
    profitLoss: profit,
    returnPercent: returnPercent(profit, totalInvested),
    dividendIncome,
    totalReturn,
    totalReturnPercent: returnPercent(totalReturn, totalInvested),
    allocationPercent: null,
    priceStatus: input.price?.status ?? 'missing',
    provider: input.price?.provider ?? null,
    priceCapturedAt: input.price?.capturedAt ?? null,
    priceDate: input.price?.priceDate ?? null,
  };
}

/** Ranking value: what a position is worth, or what it cost when unpriced. */
function sortKey(position: Position): string {
  return position.currentValue ?? position.totalInvested;
}

/**
 * Aggregates every position into the portfolio the dashboard renders.
 *
 * Positions without a price still contribute their cost to `totalInvested`, so
 * "how much have I put in" is always answerable; they contribute nothing to
 * `currentValue`, and their absence is reported through `hasIncompletePricing`
 * rather than silently rolled into the total.
 */
export function computePortfolio(inputs: readonly PositionInput[]): Portfolio {
  const positions = inputs.map(computePosition);

  const totals = netAmounts(
    positions.map((position) => ({
      investedAmount: position.totalInvested,
      shares: position.totalShares,
    })),
  );

  const pricedPositions = positions.filter((position) => position.currentValue !== null);
  const hasIncompletePricing = pricedPositions.length < positions.length;

  const portfolioValue =
    pricedPositions.length === 0
      ? null
      : roundMoney(
          pricedPositions.reduce(
            (sum, position) => add(sum, position.currentValue as string),
            parseDecimal('0'),
          ),
        );

  // An unpriced holding is left out of the comparison, not counted as worth
  // nothing: its cost stays in `totalInvested`, but subtracting it from a value
  // that does not include it would report a loss that does not exist.
  const pricedInvested = netAmounts(
    pricedPositions.map((position) => ({
      investedAmount: position.totalInvested,
      shares: position.totalShares,
    })),
  ).totalInvested;

  const portfolioProfit = profitLoss(portfolioValue, pricedInvested);

  const dividendIncome = sumMoney(
    positions.map((position) => position.dividendIncome),
    'dividend',
  );
  const portfolioReturn = withDividends(
    portfolioProfit,
    sumMoney(
      pricedPositions.map((position) => position.dividendIncome),
      'dividend',
    ),
  );

  const ranked = [...positions].sort((a, b) =>
    parseDecimal(sortKey(b)).comparedTo(parseDecimal(sortKey(a))),
  );

  const withAllocation = ranked.map((position) => ({
    ...position,
    allocationPercent:
      portfolioValue === null ? null : allocationPercent(position.currentValue, portfolioValue),
  }));

  const allTransactions = inputs.flatMap((input) => input.transactions);

  return {
    positions: withAllocation,
    totalInvested: totals.totalInvested,
    pricedInvested,
    totalShares: roundShares(totals.totalShares),
    currentValue: portfolioValue,
    profitLoss: portfolioProfit,
    returnPercent: returnPercent(portfolioProfit, pricedInvested),
    dividendIncome,
    totalReturn: portfolioReturn,
    totalReturnPercent: returnPercent(portfolioReturn, pricedInvested),
    dcaPerMonth: dcaPerMonth(allTransactions),
    transactionCount: allTransactions.length,
    hasIncompletePricing,
  };
}
