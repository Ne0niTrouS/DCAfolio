import { describe, expect, it, vi } from 'vitest';

import { fetchAll } from '../fetch-all';

function pagedSource(total: number) {
  const rows = Array.from({ length: total }, (_, index) => ({ id: index }));
  return vi.fn((from: number, to: number) =>
    Promise.resolve({ data: rows.slice(from, to + 1), error: null }),
  );
}

describe('fetchAll', () => {
  it('keeps asking until a page comes back short', async () => {
    const source = pagedSource(2500);

    const rows = await fetchAll(source, 1000);

    expect(rows).toHaveLength(2500);
    expect(rows.at(-1)).toEqual({ id: 2499 });
    expect(source.mock.calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it('asks once more after a full last page, since it cannot know it was the last', async () => {
    const source = pagedSource(2000);

    expect(await fetchAll(source, 1000)).toHaveLength(2000);
    expect(source).toHaveBeenCalledTimes(3);
  });

  it('makes one request for a small result', async () => {
    const source = pagedSource(3);

    expect(await fetchAll(source)).toHaveLength(3);
    expect(source).toHaveBeenCalledTimes(1);
  });

  it('fails rather than returning part of the data', async () => {
    let call = 0;
    const source = vi.fn(() =>
      Promise.resolve(
        call++ === 0
          ? { data: Array.from({ length: 2 }, () => ({})), error: null }
          : { data: null, error: new Error('boom') },
      ),
    );

    await expect(fetchAll(source, 2)).rejects.toThrow('boom');
  });
});
