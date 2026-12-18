import { allocationByClass, valueSeries } from '@dcafolio/calculation';
import { toHoldingHistories } from '@dcafolio/data';
import { todayIsoDate } from '@dcafolio/shared';
import { useMemo, type CSSProperties } from 'react';

import { Panel } from '@/components/Panel';
import { PieIcon } from '@/components/icons';
import { EmptyState, ErrorState } from '@/components/states';
import { MarketStatusStrip } from '@/features/market-data/MarketStatusStrip';
import { SyncLogPanel } from '@/features/market-data/SyncLogPanel';
import { syncStateFrom } from '@/features/market-data/market-status';
import { useAutoSyncOnVisit } from '@/features/market-data/use-auto-sync';
import { useLatestPrices } from '@/features/market-data/use-latest-prices';
import { useMarketStatus } from '@/features/market-data/use-market-status';
import { usePriceHistory } from '@/features/market-data/use-price-history';
import { useSyncLogs } from '@/features/market-data/use-sync-logs';
import { syncErrorKey, useSyncPrices } from '@/features/market-data/use-sync-prices';
import { DashboardSkeleton } from '@/features/portfolio/DashboardSkeleton';
import { AssetPerformanceTable } from '@/features/portfolio/AssetPerformanceTable';
import { ClassAllocationPanel } from '@/features/portfolio/ClassAllocationPanel';
import { PortfolioSummaryCard } from '@/features/portfolio/PortfolioSummaryCard';
import { PortfolioValuePanel } from '@/features/portfolio/PortfolioValuePanel';
import { PositionList } from '@/features/portfolio/PositionList';
import { RecentTransactions } from '@/features/portfolio/RecentTransactions';
import { SummaryCard } from '@/features/portfolio/SummaryCard';
import { investedSeries } from '@/features/portfolio/invested-series';
import { usePortfolio } from '@/features/portfolio/use-portfolio';
import { useT } from '@/i18n/use-language';
import { mapDataError } from '@/lib/errors';

export function DashboardPage() {
  const t = useT();
  const { portfolio, transactions, isLoading, error, refetch, isEmpty } = usePortfolio();
  const pricesQuery = useLatestPrices();
  const marketStatus = useMarketStatus();
  const sync = useSyncPrices();
  // Each visit fetches prices, as the Sync button does, at most every five minutes.
  useAutoSyncOnVisit(() => sync.mutate());

  const series = useMemo(() => investedSeries(transactions), [transactions]);
  const classes = useMemo(() => allocationByClass(portfolio.positions), [portfolio.positions]);

  const heldIds = useMemo(
    () => portfolio.positions.map((position) => position.stockId),
    [portfolio.positions],
  );
  const priceHistory = usePriceHistory(heldIds);
  const syncLogs = useSyncLogs();
  const valuePoints = useMemo(
    () => valueSeries(toHoldingHistories(transactions, priceHistory.data ?? [])),
    [transactions, priceHistory.data],
  );

  // Derived from the mutation rather than tracked separately, so the panel
  // cannot claim a success the request never had.
  const syncState = syncStateFrom(sync.data, syncErrorKey(sync.error), sync.isPending);

  return (
    <section className="flex flex-col gap-5">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight text-ink">
          {t('dashboard.title')}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">{t('dashboard.welcome')}</p>
      </header>

      {isLoading ? <DashboardSkeleton /> : null}

      {!isLoading && error ? (
        <ErrorState
          title={t('dashboard.loadError')}
          description={t(mapDataError(error))}
          onRetry={() => void refetch()}
        />
      ) : null}

      {/* No call to action here. Purchases are recorded from History; the
          dashboard reports the portfolio rather than inviting edits to it. */}
      {!isLoading && !error && isEmpty ? (
        <EmptyState title={t('dashboard.emptyTitle')} description={t('dashboard.emptyBody')} />
      ) : null}

      {/* The stagger runs top to bottom so the eye lands on the headline
          figures first. It reveals content that is already rendered — nothing
          here waits on an animation, and reduced-motion skips all of it. */}
      {!isLoading && !error && !isEmpty ? (
        <>
          <div className="enter">
            <PortfolioSummaryCard portfolio={portfolio} />
          </div>

          <div className="enter" style={{ '--enter-delay': '60ms' } as CSSProperties}>
            <MarketStatusStrip
              prices={pricesQuery.data ?? []}
              marketState={marketStatus.data?.state ?? 'unknown'}
              failed={pricesQuery.isError}
              onSync={() => sync.mutate()}
              sync={syncState}
            />
          </div>

          <div
            className="enter grid grid-cols-1 gap-4 xl:grid-cols-2"
            style={{ '--enter-delay': '120ms' } as CSSProperties}
          >
            <Panel title={t('dashboard.allocation')} icon={<PieIcon />}>
              <PositionList
                positions={portfolio.positions}
                totalInvested={portfolio.totalInvested}
              />
            </Panel>

            <ClassAllocationPanel rows={classes} />
          </div>

          <div className="enter" style={{ '--enter-delay': '150ms' } as CSSProperties}>
            <PortfolioValuePanel
              valuePoints={valuePoints}
              investedPoints={series}
              today={todayIsoDate()}
            />
          </div>

          <div className="enter" style={{ '--enter-delay': '165ms' } as CSSProperties}>
            <AssetPerformanceTable positions={portfolio.positions} />
          </div>

          <div
            className="enter grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"
            style={{ '--enter-delay': '180ms' } as CSSProperties}
          >
            <RecentTransactions transactions={transactions} />
            <div className="flex flex-col gap-4">
              <SummaryCard portfolio={portfolio} />
              <SyncLogPanel logs={syncLogs.data ?? []} failed={syncLogs.isError} />
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
