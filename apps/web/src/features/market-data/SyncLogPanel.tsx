import { formatDateTime } from '@dcafolio/shared';

import { Panel } from '@/components/Panel';
import { ClockIcon } from '@/components/icons';
import { useT } from '@/i18n/use-language';

import { providerLabel } from './market-status';
import type { SyncLog, SyncLogStatus } from './use-sync-logs';

const STATUS_TONE: Record<SyncLogStatus, string> = {
  running: 'text-ink-muted',
  success: 'text-accent-strong',
  partial: 'text-amber-600',
  failed: 'text-loss',
};

/**
 * The last few price syncs, each with what it achieved and what failed.
 *
 * The failure detail is the function's own log line, in English, shown as it
 * was written: it names symbols and causes, which is data rather than wording,
 * and paraphrasing it would lose the part that says what to fix.
 */
export function SyncLogPanel({ logs, failed }: { logs: SyncLog[]; failed: boolean }) {
  const t = useT();

  return (
    <Panel title={t('sync.title')} icon={<ClockIcon />}>
      {failed ? (
        <p className="py-4 text-sm text-loss">{t('sync.loadError')}</p>
      ) : logs.length === 0 ? (
        <p className="py-4 text-sm text-ink-muted">{t('sync.empty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-subtle">
          {logs.map((log) => (
            <li key={log.id} className="flex flex-col gap-1 py-2.5 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="tnum text-ink">{formatDateTime(log.startedAt)}</span>
                <span className={`font-semibold ${STATUS_TONE[log.status]}`}>
                  {t(`sync.status.${log.status}`)}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-ink-muted">
                <span>
                  {t('sync.counts', {
                    success: String(log.successCount),
                    total: String(log.totalAssets),
                  })}
                </span>
                <span>
                  {t('sync.sources', {
                    providers: log.provider
                      .split('+')
                      .map((id) => providerLabel(id) ?? id)
                      .join(', '),
                  })}
                </span>
              </div>
              {log.errorMessage ? (
                <p className="text-xs text-ink-muted">
                  <span className="font-medium">{t('sync.details')}</span>{' '}
                  <code className="break-words font-mono text-ink">{log.errorMessage}</code>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
