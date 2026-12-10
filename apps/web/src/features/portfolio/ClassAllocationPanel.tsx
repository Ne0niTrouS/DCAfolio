import type { ClassAllocation } from '@dcafolio/calculation';
import { formatMoney, formatPercent } from '@dcafolio/shared';

import { Panel } from '@/components/Panel';
import { PieIcon } from '@/components/icons';
import { useT } from '@/i18n/use-language';

/** Bar colour per class, so the same class reads the same everywhere. */
const CLASS_COLOUR: Record<ClassAllocation['assetClass'], string> = {
  thai_stock: 'bg-accent',
  mutual_fund: 'bg-sky-500',
  gold: 'bg-amber-500',
};

/**
 * How the portfolio's value splits across Thai stocks, funds and gold.
 *
 * Each row states its value and percentage in text; the bar only repeats the
 * percentage, so nothing depends on reading a colour or a length.
 */
export function ClassAllocationPanel({ rows }: { rows: ClassAllocation[] }) {
  const t = useT();

  return (
    <Panel title={t('dashboard.classAllocation')} icon={<PieIcon />}>
      {rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-muted">{t('dashboard.noChartData')}</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {rows.map((row) => (
            <li key={row.assetClass} className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="flex items-baseline gap-2">
                  <span className="font-semibold text-ink">
                    {t(`assetClass.${row.assetClass}`)}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {t('dashboard.classHoldings', { count: String(row.positionCount) })}
                  </span>
                </span>
                {row.value === null ? (
                  <span className="text-sm text-ink-muted">{t('dashboard.classUnpriced')}</span>
                ) : (
                  <span className="flex items-baseline gap-2 text-sm">
                    <span className="tnum text-ink">{formatMoney(row.value)}</span>
                    <span className="tnum font-semibold text-ink">
                      {formatPercent(row.percent)}
                    </span>
                  </span>
                )}
              </div>
              <div
                aria-hidden="true"
                className="h-2 overflow-hidden rounded-full bg-surface-sunken"
              >
                <div
                  className={`grow-bar h-full origin-left rounded-full ${CLASS_COLOUR[row.assetClass]}`}
                  style={{ width: `${row.percent ?? 0}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
