import { sumMoney } from '@dcafolio/calculation';
import {
  formatDate,
  formatMoney,
  todayIsoDate,
  type DividendWithStock,
} from '@dcafolio/shared';
import { useMemo, useState } from 'react';

import { Button } from '@/components/Button';
import { EmptyState, ErrorState } from '@/components/states';
import { DeleteDividendDialog } from '@/features/dividends/DeleteDividendDialog';
import { DividendDialog } from '@/features/dividends/DividendDialog';
import { useDividends } from '@/features/dividends/queries';
import { HistorySkeleton } from '@/features/transactions/HistorySkeleton';
import { ownedStocks } from '@/features/transactions/owned-stocks';
import { useTransactions } from '@/features/transactions/queries';
import { useT } from '@/i18n/use-language';
import { mapDataError } from '@/lib/errors';

/**
 * Dividends received, kept apart from purchases. A dividend is income: it
 * never changes what a holding cost or how much of it there is.
 */
export function DividendsPage() {
  const t = useT();
  const dividends = useDividends();
  const transactions = useTransactions();

  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<DividendWithStock | null>(null);
  const [deleting, setDeleting] = useState<DividendWithStock | null>(null);

  // A dividend is paid on something held, so only held assets are offered.
  const held = useMemo(() => ownedStocks(transactions.data ?? []), [transactions.data]);
  const list = useMemo(() => dividends.data ?? [], [dividends.data]);
  const total = useMemo(
    () =>
      sumMoney(
        list.map((dividend) => dividend.amount),
        'dividend',
      ),
    [list],
  );

  const isLoading = dividends.isLoading || transactions.isLoading;
  const today = todayIsoDate();

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-ink">
            {t('dividend.title')}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">{t('dividend.description')}</p>
        </div>
        {held.length > 0 ? (
          <Button onClick={() => setAdding(true)}>{t('dividend.add')}</Button>
        ) : null}
      </div>

      {isLoading ? <HistorySkeleton /> : null}

      {!isLoading && dividends.error ? (
        <ErrorState
          title={t('dividend.loadError')}
          description={t(mapDataError(dividends.error))}
          onRetry={() => void dividends.refetch()}
        />
      ) : null}

      {!isLoading && !dividends.error && held.length === 0 && list.length === 0 ? (
        <EmptyState title={t('dividend.emptyTitle')} description={t('dividend.noHoldings')} />
      ) : null}

      {!isLoading && !dividends.error && held.length > 0 && list.length === 0 ? (
        <EmptyState title={t('dividend.emptyTitle')} description={t('dividend.emptyBody')} />
      ) : null}

      {!isLoading && !dividends.error && list.length > 0 ? (
        <>
          <div className="rounded-2xl border border-border-subtle bg-surface-raised p-4 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              {t('dividend.total')}
            </p>
            <p className="tnum mt-1 text-2xl font-semibold tracking-tight text-ink">
              {formatMoney(total)}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              {t('dividend.count', { count: String(list.length) })}
            </p>
          </div>

          <ul aria-label={t('dividend.title')} className="flex flex-col gap-2">
            {list.map((dividend) => (
              <li
                key={dividend.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl border border-border-subtle bg-surface-raised px-4 py-3 text-sm shadow-sm"
              >
                <div className="min-w-0">
                  <p className="flex items-baseline gap-2">
                    <span className="font-semibold text-ink">{dividend.stock.symbol}</span>
                    <span className="tnum text-ink-muted">{formatDate(dividend.payDate)}</span>
                  </p>
                  {dividend.note ? (
                    <p className="mt-0.5 truncate text-xs text-ink-muted">{dividend.note}</p>
                  ) : null}
                </div>
                <div className="flex items-center gap-3">
                  <span className="tnum font-semibold text-ink">
                    {formatMoney(dividend.amount)}
                  </span>
                  <button
                    type="button"
                    className="text-sm font-medium text-accent-strong hover:underline"
                    onClick={() => setEditing(dividend)}
                  >
                    {t('common.edit')}
                  </button>
                  <button
                    type="button"
                    className="text-sm font-medium text-loss hover:underline"
                    onClick={() => setDeleting(dividend)}
                  >
                    {t('common.delete')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {adding ? (
        <DividendDialog stocks={held} today={today} onClose={() => setAdding(false)} />
      ) : null}
      {editing ? (
        <DividendDialog
          stocks={held}
          dividend={editing}
          today={today}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {deleting ? (
        <DeleteDividendDialog dividend={deleting} onClose={() => setDeleting(null)} />
      ) : null}
    </section>
  );
}
