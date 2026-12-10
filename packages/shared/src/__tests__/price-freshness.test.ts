import { describe, expect, it } from 'vitest';

import { bangkokDate, earliestCurrentDate, isPriceDateCurrent } from '../price-freshness';

describe('bangkokDate', () => {
  it('reads the calendar date in Bangkok, seven hours ahead of UTC', () => {
    expect(bangkokDate('2026-12-10T03:00:00.000Z')).toBe('2026-12-10');
  });

  it('rolls over at Bangkok midnight, not UTC midnight', () => {
    // 17:30 UTC on the 10th is 00:30 on the 11th in Bangkok.
    expect(bangkokDate('2026-12-10T17:30:00.000Z')).toBe('2026-12-11');
    expect(bangkokDate('2026-12-10T16:59:59.000Z')).toBe('2026-12-10');
  });

  it('accepts a Date', () => {
    expect(bangkokDate(new Date('2026-12-10T12:00:00.000Z'))).toBe('2026-12-10');
  });

  it('answers null for something that is not a time', () => {
    expect(bangkokDate('not a date')).toBeNull();
  });
});

describe('earliestCurrentDate', () => {
  it('steps back one weekday mid-week', () => {
    expect(earliestCurrentDate('2026-12-10', 1)).toBe('2026-12-09');
  });

  it('steps over the weekend from a Monday', () => {
    expect(earliestCurrentDate('2026-12-14', 1)).toBe('2026-12-11');
  });

  it('treats Friday as the last business day seen from a weekend', () => {
    expect(earliestCurrentDate('2026-12-12', 1)).toBe('2026-12-11');
    expect(earliestCurrentDate('2026-12-13', 1)).toBe('2026-12-11');
  });

  it('allows a longer lag, still counting only weekdays', () => {
    expect(earliestCurrentDate('2026-12-14', 2)).toBe('2026-12-10');
  });

  it('allows only today with no lag', () => {
    expect(earliestCurrentDate('2026-12-10', 0)).toBe('2026-12-10');
  });
});

describe('isPriceDateCurrent', () => {
  it("accepts today's price", () => {
    expect(isPriceDateCurrent('2026-12-10', '2026-12-10', 1)).toBe(true);
  });

  it("accepts yesterday's close for a one-day lag", () => {
    expect(isPriceDateCurrent('2026-12-09', '2026-12-10', 1)).toBe(true);
  });

  it('rejects a price older than the lag allows', () => {
    expect(isPriceDateCurrent('2026-12-08', '2026-12-10', 1)).toBe(false);
  });

  it("accepts Friday's close all weekend and on Monday", () => {
    expect(isPriceDateCurrent('2026-12-11', '2026-12-13', 1)).toBe(true);
    expect(isPriceDateCurrent('2026-12-11', '2026-12-14', 1)).toBe(true);
  });

  it("rejects Thursday's close on Monday", () => {
    expect(isPriceDateCurrent('2026-12-10', '2026-12-14', 1)).toBe(false);
  });

  it('never vouches for a date it cannot read', () => {
    expect(isPriceDateCurrent('not a date', '2026-12-10', 1)).toBe(false);
    expect(isPriceDateCurrent('2026-12-10', 'not a date', 1)).toBe(false);
  });
});
