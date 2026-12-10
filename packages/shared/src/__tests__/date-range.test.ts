import { describe, expect, it } from 'vitest';

import { CHART_RANGES, rangeStartDate } from '../date-range';

describe('rangeStartDate', () => {
  it('offers the ranges the dashboard shows, in order', () => {
    expect(CHART_RANGES).toEqual(['1M', '3M', '6M', '1Y', 'ALL']);
  });

  it('counts back whole calendar months and years', () => {
    expect(rangeStartDate('2026-12-10', '1M')).toBe('2026-11-10');
    expect(rangeStartDate('2026-12-10', '3M')).toBe('2026-09-10');
    expect(rangeStartDate('2026-12-10', '6M')).toBe('2026-06-10');
    expect(rangeStartDate('2026-12-10', '1Y')).toBe('2025-12-10');
  });

  it('lands on the last day of a shorter month rather than spilling into the next', () => {
    expect(rangeStartDate('2026-03-31', '1M')).toBe('2026-02-28');
    expect(rangeStartDate('2028-02-29', '1Y')).toBe('2027-02-28');
  });

  it('has no start for all time', () => {
    expect(rangeStartDate('2026-12-10', 'ALL')).toBeNull();
  });
});
