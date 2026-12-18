import type { AssetClass } from '@dcafolio/shared';

import { add, multiply, parseDecimal, roundMoney } from './decimal';
import type { Position, PurchaseInput } from './portfolio';
import {
  allocationPercent,
  netAmounts,
  profitLoss,
  returnPercent,
  sumMoney,
} from './primitives';

export type ClassAllocation = {
  assetClass: AssetClass;
  /** Value of the class's priced positions; `null` when none has a price. */
  value: string | null;
  /** Share of the priced portfolio's value; `null` when the class has no value. */
  percent: number | null;
  positionCount: number;
};

/**
 * How the portfolio's value splits across asset classes.
 *
 * Measured over priced positions only, as the portfolio value is: an unpriced
 * holding has no value to allocate, and counting it as zero would understate
 * its class. A class with nothing priced is still listed, with no value.
 */
export function allocationByClass(positions: readonly Position[]): ClassAllocation[] {
  const byClass = new Map<AssetClass, Position[]>();
  for (const position of positions) {
    byClass.set(position.assetClass, [...(byClass.get(position.assetClass) ?? []), position]);
  }

  const priced = positions.filter((position) => position.currentValue !== null);
  const total = sumMoney(
    priced.map((position) => position.currentValue as string),
    'value',
  );

  const rows = [...byClass.entries()].map(([assetClass, members]) => {
    const values = members
      .map((position) => position.currentValue)
      .filter((value): value is string => value !== null);
    const value = values.length === 0 ? null : sumMoney(values, 'value');
    return {
      assetClass,
      value,
      percent: value === null ? null : allocationPercent(value, total),
      positionCount: members.length,
    };
  });

  return rows.sort((a, b) => {
    if (a.value === null) return b.value === null ? 0 : 1;
    if (b.value === null) return -1;
    return parseDecimal(b.value).comparedTo(parseDecimal(a.value));
  });
}

export type DatedPrice = {
  /** ISO calendar date, `YYYY-MM-DD`. */
  priceDate: string;
  price: string;
};

/** One held asset's purchases and its recorded price history. */
export type HoldingHistory = {
  stockId: string;
  purchases: readonly PurchaseInput[];
  prices: readonly DatedPrice[];
};

export type ValuePoint = {
  /** ISO calendar date, `YYYY-MM-DD`. */
  date: string;
  /** Everything invested on or before this date. */
  invested: string;
  /**
   * What was held that day, at the latest price recorded on or before it.
   * `null` when something held had never been priced by then: a partial sum
   * would read as a fall in value that never happened.
   */
  value: string | null;
};

/**
 * Portfolio value over time, from purchases and recorded prices only.
 *
 * One point per day on which any held asset has a recorded price. Nothing is
 * interpolated or back-filled: history starts when prices were first recorded,
 * and a holding's last known price stands until a newer one exists — the same
 * rule the dashboard applies to "latest price" today.
 */
export function valueSeries(holdings: readonly HoldingHistory[]): ValuePoint[] {
  const purchaseDates = holdings.flatMap((holding) =>
    holding.purchases.map((purchase) => purchase.purchaseDate),
  );
  if (purchaseDates.length === 0) return [];
  const firstPurchase = purchaseDates.sort()[0] as string;

  const sorted = holdings.map((holding) => ({
    purchases: holding.purchases,
    prices: [...holding.prices].sort((a, b) => a.priceDate.localeCompare(b.priceDate)),
  }));

  const dates = [
    ...new Set(sorted.flatMap((holding) => holding.prices.map((price) => price.priceDate))),
  ]
    .filter((date) => date >= firstPurchase)
    .sort();

  return dates.map((date) => {
    let invested = '0';
    let value = parseDecimal('0');
    let complete = true;

    for (const holding of sorted) {
      const held = netAmounts(
        holding.purchases.filter((purchase) => purchase.purchaseDate <= date),
      );
      invested = add(invested, held.totalInvested).toString();
      if (parseDecimal(held.totalShares).isZero()) continue;

      const latest = holding.prices.filter((price) => price.priceDate <= date).at(-1);
      if (!latest) {
        complete = false;
        continue;
      }
      value = add(value, multiply(held.totalShares, parseDecimal(latest.price, 'price')));
    }

    return {
      date,
      invested: roundMoney(invested),
      value: complete ? roundMoney(value) : null,
    };
  });
}

/** One day of the profit/loss chart. */
export type ProfitPoint = {
  date: string;
  /** Everything invested on or before this date. */
  invested: string;
  /** What was held that day; `null` when something held had no price yet. */
  value: string | null;
  /** Value minus invested, to the satang; `null` on a day without a value. */
  profit: string | null;
  /** Profit as a percentage of invested; `null` without a profit or investment. */
  percent: number | null;
};

/**
 * Unrealised profit or loss for each day of a value series.
 *
 * A day without a value has no profit either: reading it as zero value would
 * draw a total loss that never happened.
 */
export function profitSeries(points: readonly ValuePoint[]): ProfitPoint[] {
  return points.map((point) => {
    const profit = profitLoss(point.value, point.invested);
    return {
      date: point.date,
      invested: point.invested,
      value: point.value,
      profit,
      percent: returnPercent(profit, point.invested),
    };
  });
}

/** Grams in one baht-weight of 96.5% gold bar, the Thai trade standard. */
export const GRAMS_PER_BAHT_WEIGHT = '15.244';

/** A gold-bar quantity in baht-weight, restated in grams to two decimals. */
export function bahtWeightToGrams(bahtWeight: string): string {
  return roundMoney(multiply(parseDecimal(bahtWeight, 'bahtWeight'), GRAMS_PER_BAHT_WEIGHT));
}
