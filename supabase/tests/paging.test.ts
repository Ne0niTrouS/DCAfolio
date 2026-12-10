import { describe, expect, it, vi } from 'vitest';

import { fetchAll } from '../functions/_shared/paging.ts';

describe('fetchAll (Edge Functions)', () => {
  it('reads past the 1,000-row page limit', async () => {
    const rows = Array.from({ length: 1500 }, (_, index) => index);
    const page = vi.fn((from: number, to: number) =>
      Promise.resolve({ data: rows.slice(from, to + 1), error: null }),
    );

    expect(await fetchAll(page)).toHaveLength(1500);
    expect(page.mock.calls).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it('fails rather than returning part of the data', async () => {
    const page = vi.fn(() => Promise.resolve({ data: null, error: new Error('boom') }));
    await expect(fetchAll(page)).rejects.toThrow('boom');
  });
});
