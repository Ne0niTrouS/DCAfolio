/**
 * Whether a price is recent enough to stand as "the latest price".
 *
 * Judged by the calendar date the price belongs to, never by minutes since it
 * was captured: a closing price is the right answer all evening, and only goes
 * out of date when a newer business day's price should exist and does not.
 *
 * Business days are Monday to Friday. Thai public holidays are not known here,
 * so a long holiday can read as stale — erring toward caution, never toward
 * vouching for an old number.
 */

/** Thailand keeps UTC+7 all year, with no daylight saving. */
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The calendar date in Bangkok at that instant, `YYYY-MM-DD`, or null. */
export function bangkokDate(instant: string | Date): string | null {
  const time = (instant instanceof Date ? instant : new Date(instant)).getTime();
  if (!Number.isFinite(time)) return null;
  return new Date(time + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

function parseIsoDate(value: string): Date | null {
  if (!ISO_DATE.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value) ? date : null;
}

function isWeekend(date: Date): boolean {
  const day = date.getUTCDay();
  return day === 0 || day === 6;
}

/**
 * The oldest price date still current on `today`, allowing `lag` business days.
 *
 * Steps back over weekdays only, so seen from a Saturday or Sunday a one-day
 * lag reaches Friday, the last day anything traded.
 */
export function earliestCurrentDate(today: string, lag: number): string | null {
  const date = parseIsoDate(today);
  if (!date) return null;

  let remaining = lag;
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() - 1);
    if (!isWeekend(date)) remaining -= 1;
  }
  return date.toISOString().slice(0, 10);
}

/** True when `priceDate` is no more than `lag` business days behind `today`. */
export function isPriceDateCurrent(priceDate: string, today: string, lag: number): boolean {
  if (!parseIsoDate(priceDate)) return false;
  const earliest = earliestCurrentDate(today, lag);
  // ISO dates compare correctly as strings.
  return earliest !== null && priceDate >= earliest;
}
