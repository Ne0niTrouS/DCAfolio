import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase', () => ({
  supabase: { functions: { invoke } },
}));

const {
  AUTO_SYNC_INTERVAL_MINUTES,
  AUTO_SYNC_STORAGE_KEY,
  shouldAutoSync,
  useAutoSyncOnVisit,
} = await import('../use-auto-sync');
const { useSyncPrices } = await import('../use-sync-prices');

const NOW = new Date('2026-08-28T12:00:00.000Z');

describe('shouldAutoSync', () => {
  it('syncs on the first visit of a browser', () => {
    expect(shouldAutoSync(null, NOW)).toBe(true);
  });

  it('waits five minutes, the same as the server', () => {
    // Asking sooner cannot produce a new price, only a `skipped` reply.
    expect(AUTO_SYNC_INTERVAL_MINUTES).toBe(5);
  });

  it('does not sync again on a visit moments later', () => {
    expect(shouldAutoSync('2026-08-28T11:58:00.000Z', NOW)).toBe(false);
  });

  it('syncs again once the interval has passed', () => {
    expect(shouldAutoSync('2026-08-28T11:55:00.000Z', NOW)).toBe(true);
    expect(shouldAutoSync('2026-08-28T09:00:00.000Z', NOW)).toBe(true);
  });

  it('matches the interval boundary exactly', () => {
    const boundary = new Date(NOW.getTime() - AUTO_SYNC_INTERVAL_MINUTES * 60_000);

    expect(shouldAutoSync(boundary.toISOString(), NOW)).toBe(true);
  });

  it('is not locked out by a marker written in the future', () => {
    // A clock disagreement must not disable syncing until that time arrives.
    expect(shouldAutoSync('2026-08-28T13:00:00.000Z', NOW)).toBe(true);
  });

  it('ignores a corrupted marker rather than trusting it', () => {
    expect(shouldAutoSync('not a date', NOW)).toBe(true);
  });
});

/** The dashboard's wiring: its own sync, started by the visit hook. */
function useDashboardVisit() {
  const sync = useSyncPrices();
  useAutoSyncOnVisit(() => sync.mutate());
}

describe('syncing on a visit', () => {
  function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }

  beforeEach(() => {
    localStorage.clear();
    invoke.mockReset();
    invoke.mockResolvedValue({
      data: { provider: 'yahoo', captured: 1, stale: 0 },
      error: null,
    });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('syncs when the dashboard is opened', async () => {
    renderHook(() => useDashboardVisit(), { wrapper });

    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1));
    expect(invoke).toHaveBeenCalledWith('market-data', expect.anything());
  });

  it('syncs again on a later visit once five minutes have passed', async () => {
    const first = renderHook(() => useDashboardVisit(), { wrapper });
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1));
    first.unmount();

    vi.setSystemTime(new Date(NOW.getTime() + 6 * 60_000));
    renderHook(() => useDashboardVisit(), { wrapper });

    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
  });

  it('does not sync on a visit within five minutes of the last', async () => {
    const first = renderHook(() => useDashboardVisit(), { wrapper });
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1));
    first.unmount();

    vi.setSystemTime(new Date(NOW.getTime() + 2 * 60_000));
    renderHook(() => useDashboardVisit(), { wrapper });

    await act(async () => {});
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('counts a press of the Sync button as the last attempt', async () => {
    // Otherwise opening the dashboard right after pressing Sync would ask the
    // server again, only to be told to wait.
    const button = renderHook(() => useSyncPrices(), { wrapper });
    await act(async () => {
      await button.result.current.mutateAsync();
    });
    expect(localStorage.getItem(AUTO_SYNC_STORAGE_KEY)).toBe(NOW.toISOString());

    renderHook(() => useDashboardVisit(), { wrapper });
    await act(async () => {});
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});
