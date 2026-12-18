import { allocationByClass, valueSeries, type Position } from '@dcafolio/calculation';
import {
  fetchDividends,
  fetchPriceHistory,
  fetchStocks,
  fetchSyncLogs,
  fetchTransactions,
  toHoldingHistories,
  type DataClient,
  type PriceHistoryRow,
} from '@dcafolio/data';
import {
  bangkokDate,
  CHART_RANGES,
  rangeStartDate,
  type AssetClass,
  type ChartRange,
  type Stock,
} from '@dcafolio/shared';

import { loadSnapshot } from './portfolio-snapshot';
import { resolveSymbol, ToolInputError } from './symbols';

export type ToolContext = { client: DataClient; now: Date };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 1000;

function checkDate(name: string, value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  if (!ISO_DATE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new ToolInputError(`${name} must be a date written YYYY-MM-DD, got ${value}`);
  }
  return value;
}

function checkPeriod(from: string | undefined, to: string | undefined) {
  const period = { from: checkDate('from', from), to: checkDate('to', to) };
  if (period.from && period.to && period.from > period.to) {
    throw new ToolInputError(`from (${period.from}) is later than to (${period.to})`);
  }
  return period;
}

function checkRange(range: string): ChartRange {
  if (!(CHART_RANGES as readonly string[]).includes(range)) {
    throw new ToolInputError(`range must be one of ${CHART_RANGES.join(', ')}, got ${range}`);
  }
  return range as ChartRange;
}

/** "Today" is a Bangkok date: that is the calendar prices and purchases are dated in. */
function rangeStart(now: Date, range: ChartRange): string | null {
  const today = bangkokDate(now);
  return today === null ? null : rangeStartDate(today, range);
}

/**
 * Finds a symbol among listed assets, then among the owner's own purchases,
 * so an asset since retired from the register still answers.
 */
async function stockFor(client: DataClient, symbol: string): Promise<Stock> {
  const listed = await fetchStocks(client);
  try {
    return resolveSymbol(listed, symbol);
  } catch (error) {
    const held = (await fetchTransactions(client)).map((transaction) => transaction.stock);
    if (held.some((stock) => stock.symbol.toUpperCase() === symbol.trim().toUpperCase())) {
      return resolveSymbol(held, symbol);
    }
    throw error;
  }
}

function holdingOf(position: Position) {
  return {
    symbol: position.symbol,
    nameTh: position.nameTh,
    assetClass: position.assetClass,
    unit: position.unit,
    transactionCount: position.transactionCount,
    totalInvested: position.totalInvested,
    quantity: position.totalShares,
    averageCost: position.averageCost,
    currentPrice: position.currentPrice,
    priceDate: position.priceDate,
    priceStatus: position.priceStatus,
    provider: position.provider,
    currentValue: position.currentValue,
    profitLoss: position.profitLoss,
    returnPercent: position.returnPercent,
    dividendIncome: position.dividendIncome,
    totalReturn: position.totalReturn,
    totalReturnPercent: position.totalReturnPercent,
    allocationPercent: position.allocationPercent,
  };
}

export async function getPortfolioSummary(ctx: ToolContext, _input: object) {
  const { portfolio } = await loadSnapshot(ctx.client, ctx.now);
  return {
    asOf: ctx.now.toISOString(),
    currency: 'THB',
    positionCount: portfolio.positions.length,
    transactionCount: portfolio.transactionCount,
    totalInvested: portfolio.totalInvested,
    pricedInvested: portfolio.pricedInvested,
    currentValue: portfolio.currentValue,
    profitLoss: portfolio.profitLoss,
    returnPercent: portfolio.returnPercent,
    dividendIncome: portfolio.dividendIncome,
    totalReturn: portfolio.totalReturn,
    totalReturnPercent: portfolio.totalReturnPercent,
    dcaPerMonth: portfolio.dcaPerMonth,
    hasIncompletePricing: portfolio.hasIncompletePricing,
  };
}

export async function listHoldings(ctx: ToolContext, input: { assetClass?: AssetClass }) {
  const { portfolio } = await loadSnapshot(ctx.client, ctx.now);
  const positions = input.assetClass
    ? portfolio.positions.filter((position) => position.assetClass === input.assetClass)
    : portfolio.positions;
  return { holdings: positions.map(holdingOf) };
}

export async function getAllocation(ctx: ToolContext, _input: object) {
  const { portfolio } = await loadSnapshot(ctx.client, ctx.now);
  return { allocation: allocationByClass(portfolio.positions) };
}

export async function listTransactions(
  ctx: ToolContext,
  input: { symbol?: string; from?: string; to?: string; limit?: number },
) {
  const period = checkPeriod(input.from, input.to);
  const stockId = input.symbol ? (await stockFor(ctx.client, input.symbol)).id : undefined;
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);

  const transactions = await fetchTransactions(ctx.client, { stockId, ...period });
  return {
    total: transactions.length,
    transactions: transactions.slice(0, limit).map((transaction) => ({
      date: transaction.purchaseDate,
      symbol: transaction.stock.symbol,
      nameTh: transaction.stock.nameTh,
      assetClass: transaction.stock.assetClass,
      investedAmount: transaction.investedAmount,
      quantity: transaction.shares,
      unit: transaction.stock.unit,
    })),
  };
}

export async function listDividends(
  ctx: ToolContext,
  input: { symbol?: string; from?: string; to?: string },
) {
  const period = checkPeriod(input.from, input.to);
  const stockId = input.symbol ? (await stockFor(ctx.client, input.symbol)).id : undefined;

  const dividends = await fetchDividends(ctx.client, { stockId, ...period });
  return {
    total: dividends.length,
    dividends: dividends.map((dividend) => ({
      payDate: dividend.payDate,
      symbol: dividend.stock.symbol,
      amount: dividend.amount,
      note: dividend.note,
    })),
  };
}

/** One price per day, the last captured winning — the rule the dashboard's chart uses. */
function lastPerDay(rows: readonly PriceHistoryRow[]): PriceHistoryRow[] {
  const byDay = new Map<string, PriceHistoryRow>();
  for (const row of rows) {
    const current = byDay.get(row.price_date);
    if (!current || row.captured_at > current.captured_at) byDay.set(row.price_date, row);
  }
  return [...byDay.values()].sort((a, b) => a.price_date.localeCompare(b.price_date));
}

export async function getPriceHistory(
  ctx: ToolContext,
  input: { symbol: string; range?: ChartRange },
) {
  const range = checkRange(input.range ?? '3M');
  const stock = await stockFor(ctx.client, input.symbol);
  const start = rangeStart(ctx.now, range);

  const rows = await fetchPriceHistory(ctx.client, [stock.id]);
  return {
    symbol: stock.symbol,
    range,
    prices: lastPerDay(rows)
      .filter((row) => start === null || row.price_date >= start)
      .map((row) => ({
        date: row.price_date,
        price: typeof row.price === 'string' ? row.price : String(row.price),
        provider: row.provider,
      })),
  };
}

export async function getPortfolioValueHistory(
  ctx: ToolContext,
  input: { range?: ChartRange },
) {
  const range = checkRange(input.range ?? '1Y');
  const start = rangeStart(ctx.now, range);

  const transactions = await fetchTransactions(ctx.client);
  const stockIds = [...new Set(transactions.map((transaction) => transaction.stockId))];
  const prices = stockIds.length > 0 ? await fetchPriceHistory(ctx.client, stockIds) : [];

  return {
    range,
    points: valueSeries(toHoldingHistories(transactions, prices)).filter(
      (point) => start === null || point.date >= start,
    ),
  };
}

export async function getSyncStatus(ctx: ToolContext, input: { limit?: number }) {
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? 5), 1), 50);
  const [runs, { portfolio }] = await Promise.all([
    fetchSyncLogs(ctx.client, limit),
    loadSnapshot(ctx.client, ctx.now),
  ]);
  return {
    runs,
    staleCount: portfolio.positions.filter((position) => position.priceStatus === 'stale')
      .length,
    missingCount: portfolio.positions.filter((position) => position.priceStatus === 'missing')
      .length,
  };
}
