import type { Stock } from '@dcafolio/shared';

/** A mistake in what the caller asked for, reported back to it as such. */
export class ToolInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolInputError';
  }
}

/** Matches a typed symbol the way a person means it: any case, stray spaces. */
export function resolveSymbol(stocks: readonly Stock[], symbol: string): Stock {
  const wanted = symbol.trim().toUpperCase();
  const found = stocks.find((stock) => stock.symbol.toUpperCase() === wanted);
  if (!found) throw new ToolInputError(`unknown symbol: ${symbol.trim()}`);
  return found;
}
