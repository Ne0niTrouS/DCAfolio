/**
 * Product identity. The subtitle is UI copy and lives in the web app's
 * translation dictionaries instead, so it can be shown in Thai or English.
 */
export const APP_NAME = 'DCAfolio';
export const APP_CREDIT = 'NeOniTrouS';

/**
 * The markets in scope for V2 (CLAUDE.md §3.4), mirrored by the
 * `stocks_market_known` constraint. Widening this is a scope change.
 */
export const SUPPORTED_MARKETS = ['SET', 'FUND', 'GOLD'] as const;
export type Market = (typeof SUPPORTED_MARKETS)[number];

export const ASSET_CLASSES = ['thai_stock', 'mutual_fund', 'gold'] as const;
export type AssetClass = (typeof ASSET_CLASSES)[number];

/** What a quantity counts: shares of a stock, units of a fund, baht-weight of gold. */
export const ASSET_UNITS = ['share', 'unit', 'baht_weight'] as const;
export type AssetUnit = (typeof ASSET_UNITS)[number];

/**
 * How many business days a fund's NAV may trail today and still be the newest
 * there can be. Measured against the SEC feed: a NAV appears about two
 * business days after its date (the 2026-12-08 NAV on 2026-12-11), and Thai
 * public holidays, which the weekday count cannot see, add a day or more.
 */
export const FUND_MAX_LAG_BUSINESS_DAYS = 4;

export function maxPriceLagFor(assetClass: AssetClass): number {
  return assetClass === 'mutual_fund'
    ? FUND_MAX_LAG_BUSINESS_DAYS
    : PRICE_MAX_LAG_BUSINESS_DAYS;
}

/**
 * Decimal places a unit price is shown with. A fund's NAV is published to four
 * decimals and rounding it to two would hide real movement; everything else
 * trades in satang.
 */
export function priceDecimals(assetClass: AssetClass): number {
  return assetClass === 'mutual_fund' ? 4 : MONEY_DECIMALS;
}

export const CURRENCY_CODE = 'THB';
export const CURRENCY_SYMBOL = '฿';

/** Decimal places used at the display/storage boundary. */
export const MONEY_DECIMALS = 2;
export const SHARE_DECIMALS = 4;
export const PERCENT_DECIMALS = 2;

/**
 * How many business days a price date may trail today (in Bangkok) and still be
 * the latest price. One allows yesterday's close until today's exists. Judged
 * at read time, so staleness stays honest when nothing is syncing.
 */
export const PRICE_MAX_LAG_BUSINESS_DAYS = 1;
