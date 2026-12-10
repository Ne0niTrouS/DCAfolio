/** The periods a history chart can be narrowed to. */
export const CHART_RANGES = ['1M', '3M', '6M', '1Y', 'ALL'] as const;
export type ChartRange = (typeof CHART_RANGES)[number];

const MONTHS: Record<Exclude<ChartRange, 'ALL'>, number> = { '1M': 1, '3M': 3, '6M': 6, '1Y': 12 };

/**
 * The first date shown for `range`, counting back from `today` (`YYYY-MM-DD`),
 * or null for all time. A day that does not exist in the target month becomes
 * that month's last day: one month before 31 March is 28 February, not 3 March.
 */
export function rangeStartDate(today: string, range: ChartRange): string | null {
  if (range === 'ALL') return null;

  const [year, month, day] = today.split('-').map(Number) as [number, number, number];
  const targetMonth = month - 1 - MONTHS[range];
  const lastDay = new Date(Date.UTC(year, targetMonth + 1, 0)).getUTCDate();
  const start = new Date(Date.UTC(year, targetMonth, Math.min(day, lastDay)));
  return start.toISOString().slice(0, 10);
}
