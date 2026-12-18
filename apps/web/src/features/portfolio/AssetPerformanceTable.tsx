import type { Position } from '@dcafolio/calculation';
import { formatDate, formatMoney, priceDecimals } from '@dcafolio/shared';
import { Link } from 'react-router-dom';

import { Panel } from '@/components/Panel';
import { Quantity } from '@/components/Quantity';
import { SignedMoney, SignedPercent } from '@/components/SignedValue';
import { ListIcon } from '@/components/icons';
import { providerLabel } from '@/features/market-data/market-status';
import { useT } from '@/i18n/use-language';

const CELL = 'px-3 py-2.5 text-right whitespace-nowrap';

/**
 * One row per holding: what is held, what it cost, what it is worth now, and
 * how old that "now" is. The last column matters as much as the others: a
 * value is only as current as the price behind it.
 */
export function AssetPerformanceTable({ positions }: { positions: Position[] }) {
  const t = useT();

  return (
    <Panel title={t('perf.title')} icon={<ListIcon />}>
      <div className="relative -mx-1 overflow-x-auto">
        <table className="w-full min-w-[56rem] text-sm">
          <thead>
            <tr className="border-b border-border-subtle text-[11px] uppercase tracking-wide text-ink-muted">
              <th scope="col" className="px-3 py-2 text-left font-semibold">
                {t('perf.asset')}
              </th>
              {(
                [
                  'perf.quantity',
                  'perf.averageCost',
                  'perf.currentPrice',
                  'perf.marketValue',
                  'perf.profitLoss',
                  'perf.return',
                  'perf.lastPrice',
                ] as const
              ).map((key) => (
                <th key={key} scope="col" className="px-3 py-2 text-right font-semibold">
                  {t(key)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {positions.map((position) => (
              <tr key={position.stockId}>
                <td className="px-3 py-2.5 text-left">
                  <Link
                    to={`/stocks/${encodeURIComponent(position.symbol)}`}
                    className="font-semibold text-ink hover:underline"
                  >
                    {position.symbol}
                  </Link>
                  <span className="block text-xs text-ink-muted">
                    {t(`assetClass.${position.assetClass}`)}
                  </span>
                </td>
                <td className={`${CELL} tnum text-ink`}>
                  <Quantity value={position.totalShares} unit={position.unit} />
                </td>
                <td className={`${CELL} tnum text-ink`}>{formatMoney(position.averageCost)}</td>
                <td className={`${CELL} tnum text-ink`}>
                  {formatMoney(position.currentPrice, priceDecimals(position.assetClass))}
                </td>
                <td className={`${CELL} tnum text-ink`}>
                  {formatMoney(position.currentValue)}
                </td>
                <td className={CELL}>
                  <SignedMoney value={position.profitLoss} />
                </td>
                <td className={CELL}>
                  <SignedPercent value={position.returnPercent} />
                </td>
                <td className={`${CELL} text-ink-muted`}>
                  {position.priceDate === null ? (
                    t('perf.noPrice')
                  ) : (
                    <span className="flex flex-col items-end">
                      <span className="tnum">{formatDate(position.priceDate)}</span>
                      {position.provider ? (
                        <span className="text-xs text-ink-faint">
                          {position.provider === 'manual'
                            ? t('manualPrice.sourceName')
                            : (providerLabel(position.provider) ?? position.provider)}
                        </span>
                      ) : null}
                      {position.priceStatus === 'stale' ? (
                        <span className="text-xs font-medium text-loss">{t('perf.stale')}</span>
                      ) : null}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
