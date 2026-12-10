/**
 * Product identity. The subtitle is UI copy and lives in the web app's
 * translation dictionaries instead, so it can be shown in Thai or English.
 */
export const APP_NAME = 'DCAfolio';
export const APP_CREDIT = 'NeOniTrouS';

/** V1 is deliberately Thai SET only. Widening this is a scope change. */
export const SUPPORTED_MARKETS = ['SET'] as const;
export type Market = (typeof SUPPORTED_MARKETS)[number];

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
