import { profitSeries, type ValuePoint } from '@dcafolio/calculation';
import { CHART_RANGES, rangeStartDate, type ChartRange } from '@dcafolio/shared';
import { useMemo, useState } from 'react';

import { Panel } from '@/components/Panel';
import { TrendUpIcon } from '@/components/icons';
import { useT } from '@/i18n/use-language';

import { InvestedChart } from './InvestedChart';
import { ProfitChart } from './ProfitChart';
import { ValueChart } from './ValueChart';
import type { InvestedPoint } from './invested-series';

type PortfolioValuePanelProps = {
  valuePoints: ValuePoint[];
  /** What was put in, for before any value history exists. */
  investedPoints: InvestedPoint[];
  /** ISO `YYYY-MM-DD`, injected so the ranges are testable. */
  today: string;
};

/** Profit/loss first: it answers "am I up or down" without a subtraction. */
const VIEWS = ['profit', 'value'] as const;
type ChartView = (typeof VIEWS)[number];

/**
 * Profit/loss over time, or value against what was invested, narrowed to
 * 1M / 3M / 6M / 1Y / All.
 *
 * Value history exists only from the day prices began to be recorded; none is
 * reconstructed for earlier days. Until two days are recorded, the panel shows
 * what was invested instead and says why, rather than a one-point "trend".
 */
export function PortfolioValuePanel({
  valuePoints,
  investedPoints,
  today,
}: PortfolioValuePanelProps) {
  const t = useT();
  const [range, setRange] = useState<ChartRange>('ALL');
  const [view, setView] = useState<ChartView>('profit');
  const title = t(view === 'profit' ? 'dashboard.profitOverTime' : 'dashboard.valueOverTime');

  const valued = valuePoints.filter((point) => point.value !== null);

  const shown = useMemo(() => {
    const start = rangeStartDate(today, range);
    return start === null ? valuePoints : valuePoints.filter((point) => point.date >= start);
  }, [valuePoints, range, today]);

  if (valued.length < 2) {
    return (
      <Panel title={t('dashboard.valueOverTime')} icon={<TrendUpIcon />}>
        <p className="mb-3 text-xs text-ink-muted">{t('dashboard.valueHistoryHint')}</p>
        {investedPoints.length >= 2 ? (
          <InvestedChart points={investedPoints} label={t('dashboard.investedOverTime')} />
        ) : (
          <p className="py-8 text-center text-sm text-ink-muted">
            {t('dashboard.noChartData')}
          </p>
        )}
      </Panel>
    );
  }

  const drawable = shown.filter((point) => point.value !== null).length >= 2;
  const hasGaps = shown.some((point) => point.value === null);

  return (
    <Panel title={title} icon={<TrendUpIcon />}>
      <div
        role="group"
        aria-label={t('dashboard.chartView')}
        className="mb-2 inline-flex rounded-lg bg-surface-sunken p-0.5"
      >
        {VIEWS.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === view}
            onClick={() => setView(option)}
            className={`min-h-8 rounded-md px-3 text-xs font-semibold transition-colors ${
              option === view
                ? 'bg-surface-raised text-ink shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {t(`dashboard.view.${option}`)}
          </button>
        ))}
      </div>

      <div
        role="group"
        aria-label={t('dashboard.range')}
        className="mb-3 flex flex-wrap gap-1.5"
      >
        {CHART_RANGES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === range}
            onClick={() => setRange(option)}
            className={`min-h-9 rounded-lg px-3 text-xs font-semibold transition-colors ${
              option === range
                ? 'bg-accent text-white'
                : 'bg-surface-sunken text-ink-muted hover:text-ink'
            }`}
          >
            {t(`dashboard.range.${option}`)}
          </button>
        ))}
      </div>

      {drawable ? (
        <>
          {view === 'profit' ? (
            <ProfitChart
              points={profitSeries(shown)}
              label={title}
              seriesLabel={t('dashboard.view.profit')}
            />
          ) : (
            <ValueChart
              points={shown}
              label={title}
              valueLabel={t('dashboard.seriesValue')}
              investedLabel={t('dashboard.seriesInvested')}
            />
          )}
          {hasGaps ? (
            <p className="mt-2 text-xs text-ink-faint">{t('dashboard.valueGaps')}</p>
          ) : null}
        </>
      ) : (
        <p className="py-10 text-center text-sm text-ink-muted">
          {t('dashboard.noPointsInRange')}
        </p>
      )}
    </Panel>
  );
}
