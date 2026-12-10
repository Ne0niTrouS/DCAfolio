import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { phrase } from '@/test/i18n-harness';

import { SyncLogPanel } from '../SyncLogPanel';
import type { SyncLog } from '../use-sync-logs';

const LOGS: SyncLog[] = [
  {
    id: 'l1',
    provider: 'yahoo+huasengheng',
    startedAt: '2026-12-10T02:00:00.000Z',
    completedAt: '2026-12-10T02:00:03.000Z',
    status: 'partial',
    totalAssets: 3,
    successCount: 2,
    failedCount: 1,
    errorMessage: 'PTT: no quote',
  },
  {
    id: 'l2',
    provider: 'yahoo',
    startedAt: '2026-12-09T02:00:00.000Z',
    completedAt: '2026-12-09T02:00:02.000Z',
    status: 'success',
    totalAssets: 2,
    successCount: 2,
    failedCount: 0,
    errorMessage: null,
  },
];

describe('SyncLogPanel', () => {
  it('lists recent runs with their outcome, counts and sources', () => {
    render(<SyncLogPanel logs={LOGS} failed={false} />);

    const [first, second] = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(within(first!).getByText(phrase('sync.status.partial'))).toBeInTheDocument();
    expect(
      within(first!).getByText(phrase('sync.counts', { success: '2', total: '3' })),
    ).toBeInTheDocument();
    expect(
      within(first!).getByText(
        phrase('sync.sources', { providers: 'Yahoo Finance, Hua Seng Heng' }),
      ),
    ).toBeInTheDocument();
    expect(within(second!).getByText(phrase('sync.status.success'))).toBeInTheDocument();
  });

  it('shows exactly what failed', () => {
    render(<SyncLogPanel logs={LOGS} failed={false} />);

    const first = within(screen.getByRole('list')).getAllByRole('listitem')[0]!;
    expect(within(first).getByText(phrase('sync.details'))).toBeInTheDocument();
    expect(within(first).getByText('PTT: no quote')).toBeInTheDocument();
  });

  it('says when nothing has run', () => {
    render(<SyncLogPanel logs={[]} failed={false} />);
    expect(screen.getByText(phrase('sync.empty'))).toBeInTheDocument();
  });

  it('reports a failure to load rather than an empty history', () => {
    render(<SyncLogPanel logs={[]} failed />);
    expect(screen.getByText(phrase('sync.loadError'))).toBeInTheDocument();
    expect(screen.queryByText(phrase('sync.empty'))).not.toBeInTheDocument();
  });
});
